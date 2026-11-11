#!/usr/bin/env node
// Command line for the Citizen Blog. Every command opens the blog, joins its
// Hyperswarm topic, does one thing and exits, except `serve`, which stays up
// and seeds.
//
// Members never write to the network themselves: report and vote hand a
// finished, proven op to one of the blog's seeders (lib/submit.js), which
// appends it a few minutes later.
//
// WARNING: reading still joins Hyperswarm, and the hand-over dials the seeder
// over HyperDHT, so the seeder and the DHT see your IP address. Citizens who
// need to stay hidden must wait for the Tor transport (testigo/src/tor.js),
// which replaces lib/dial.js.

import { parseArgs } from 'node:util'
import { readFile, writeFile, mkdir } from 'node:fs/promises'
import { join } from 'node:path'
import readline from 'node:readline'
import Corestore from 'corestore'
import Hyperswarm from 'hyperswarm'
import b4a from 'b4a'
import { createMember, close as closeProver } from '@testigo/authorship'
import { CitizenBlog } from '../lib/blog.js'
import { Citizen } from '../lib/citizen.js'
import { fetchEvidence, mirrorEvidence } from '../lib/evidence.js'
import { Submissions, submitOver } from '../lib/submit.js'
import { dialSeeder } from '../lib/dial.js'

const USAGE = `citizen-blog <command> [options]

Editors
  editor                          start (or reopen) your blog, print its key, keep
                                  seeding, and take commands on stdin:
                                    add <commitment>, remove <commitment>,
                                    day [YYYY-MM-DD], name <text>, feed
  add-member <commitment>         vet a member (when no editor is running)
  remove-member <commitment>      remove a member (when no editor is running)
  day [YYYY-MM-DD]                set today's day (burner slots reset daily)

Members
  identity                        create or show your identity commitment
  report <blog> <report.json>     post under your pseudonym
  report <blog> <report.json> --burner [--slot n]   post with no link to you
  vote <blog> <post> confirm|dispute [--note text]

Anyone
  serve <blog>                    keep a copy and seed it
  evidence <blog> <post> [--out file]  fetch the first document a post cites
  feed <blog> [--politician slug]
  politician <blog> <slug>
  reputation <blog> <pseudonym>

Options
  --dir <path>   where to keep data (default .citizen-blog)
  --small-group  report --burner: send even when the blog has under 5 members
  --dev          editor: list handed-over posts at once, not in held batches`

const { positionals, values } = parseArgs({
  allowPositionals: true,
  options: {
    dir: { type: 'string', default: '.citizen-blog' },
    burner: { type: 'boolean', default: false },
    'small-group': { type: 'boolean', default: false },
    dev: { type: 'boolean', default: false },
    slot: { type: 'string', default: '0' },
    note: { type: 'string' },
    out: { type: 'string' },
    politician: { type: 'string' },
    help: { type: 'boolean', short: 'h' }
  }
})

const [command, ...args] = positionals

if (!command || values.help) {
  console.log(USAGE)
  process.exit(0)
}

const dir = values.dir
await mkdir(dir, { recursive: true })
const store = new Corestore(join(dir, 'corestore'))
await store.ready()
// Editors and seeders keep one swarm key, published in the blog so readers
// can dial them directly over HyperDHT. Members get a fresh key each run, so
// their connections can't be linked across sessions by key.
const SEEDS = ['editor', 'create', 'add-member', 'remove-member', 'day', 'serve']
const swarm = new Hyperswarm(SEEDS.includes(command) ? { keyPair: await store.createKeyPair('citizen-blog/swarm') } : {})
let peer = null
let submissions = null

try {
  await run()
} finally {
  await swarm.destroy()
  if (submissions) await submissions.close()
  if (peer) await peer.close()
  await store.close()
  await closeProver()
}

async function run() {
  switch (command) {
    case 'identity': {
      const member = await loadMember()
      console.log(member.commitment.toString())
      console.log('Give this commitment to an editor in person. Never post it next to your name.')
      return
    }

    case 'editor':
    case 'create':
    case 'add-member':
    case 'remove-member':
    case 'day': {
      const blog = await openEditor()
      if (command === 'editor' || command === 'create') {
        console.log('Blog key:', b4a.toString(blog.key, 'hex'))
        keepEvidence(blog)
        return editorConsole(blog)
      }
      if (command === 'add-member') await blog.addMember(need(args[0], 'commitment'))
      if (command === 'remove-member') await blog.removeMember(need(args[0], 'commitment'))
      if (command === 'day') await blog.setDay(args[0])
      return linger(blog)
    }

    case 'report':
    case 'vote': {
      const member = await loadMember()
      const citizen = (peer = await Citizen.open(store, blogKey(), member, { submit: submitOver(dialSeeder(() => citizen.blog)) }))
      await joinSwarm(citizen, citizen.blog.discoveryKey)
      await waitForMembership(citizen, member)

      if (command === 'vote') {
        await citizen.vote(need(args[1], 'post id'), need(args[2], 'confirm or dispute'), values.note, { at: minute() })
        console.log('Vote handed to a seeder. It is counted within a few minutes.')
        return
      }

      const body = await readReport(need(args[1], 'report.json'))
      if (values.burner) {
        const { id } = await citizen.reportAnonymously(body, { slot: Number(values.slot), allowSmallGroup: values['small-group'] })
        console.log('Burner post:', id)
      } else {
        console.log('Post:', await citizen.report(body))
      }
      console.log('Handed to a seeder. It is listed within a few minutes.')
      return
    }

    case 'serve':
    case 'evidence':
    case 'feed':
    case 'politician':
    case 'reputation': {
      const blog = (peer = new CitizenBlog(store.namespace('reader'), { bootstrap: blogKey() }))
      await blog.ready()
      await joinSwarm(blog, blog.discoveryKey)
      await blog.update()

      if (command === 'serve') {
        keepEvidence(blog)
        return seed()
      }
      if (command === 'evidence') return saveEvidence(blog)
      if (command === 'feed') return print(await blog.feed({ politician: values.politician || null }))
      if (command === 'politician') return print(await blog.politician(need(args[1], 'slug')))
      return print(await blog.reputation(need(args[1], 'pseudonym')))
    }

    default:
      console.log(USAGE)
      process.exitCode = 1
  }
}

async function openEditor() {
  const blog = (peer = new CitizenBlog(store.namespace('editor')))
  await blog.ready()
  // Posts are appended in batches every five minutes after a random hold of
  // up to ten, so the moment a post appears says little about when its
  // author was online.
  submissions = new Submissions(blog, store, values.dev ? {} : { tick: 5 * 60_000, jitter: 10 * 60_000 })
  await submissions.ready()
  await joinSwarm(blog, blog.discoveryKey)
  const me = b4a.toString(swarm.keyPair.publicKey, 'hex')
  if (!(await blog.seeders()).some((k) => b4a.toString(k, 'hex') === me)) await blog.addSeeder(swarm.keyPair.publicKey)
  return blog
}

async function joinSwarm(replicator, discoveryKey) {
  swarm.on('connection', (conn) => {
    const stream = replicator.replicate(conn)
    if (submissions) submissions.attach(stream)
  })
  const discovery = swarm.join(discoveryKey)
  await discovery.flushed()
  // Give the first peers a moment to connect.
  await swarm.flush()
  // Then dial the editors' seeders by key, which holepunches straight to them.
  const blog = replicator.blog || replicator
  await blog.update()
  for (const key of await blog.seeders()) {
    if (!b4a.equals(key, swarm.keyPair.publicKey)) swarm.joinPeer(key)
  }
}

// Claims may name a local file as `source.file`; it goes into the author's
// Hyperdrive and the claim cites it by hash (lib/evidence.js).
async function readReport(file) {
  // No postedAt from this machine's clock: the seeder stamps the hour.
  const body = JSON.parse(await readFile(file, 'utf-8'))
  for (const claim of body.claims || []) {
    if (claim.source && typeof claim.source.file === 'string') claim.source.file = await readFile(claim.source.file)
  }
  return body
}

// Seeders mirror every document a post cites, as posts arrive.
function keepEvidence(blog) {
  let running = null
  const run = () => {
    if (!running) running = blog.feed({ limit: 1000 }).then((f) => mirrorEvidence(store.namespace('evidence'), f.filter(Boolean))).catch(() => {}).finally(() => (running = null))
    return running
  }
  blog.base.on('update', run)
  run()
}

async function saveEvidence(blog) {
  const post = await blog.post(need(args[1], 'post id'))
  const source = post && post.body.claims.map((c) => c.source).find((s) => s.drive)
  if (!source) throw new Error('that post cites no document held by peers')
  const bytes = await fetchEvidence(store.namespace('reader'), source)
  if (!bytes) throw new Error('no peer has that document right now')
  const out = values.out || source.sha256
  await writeFile(out, bytes)
  console.log(`Saved ${bytes.byteLength} bytes to ${out}. SHA-256 matches the claim.`)
}

// Right after connecting the member list may not have arrived yet.
async function waitForMembership(citizen, member, timeout = 20000) {
  const commitment = member.commitment.toString()
  const until = Date.now() + timeout
  while (Date.now() < until) {
    await citizen.blog.update()
    if (await citizen.blog.isMember(commitment)) return
    await new Promise((resolve) => setTimeout(resolve, 500))
  }
}

// Stay connected long enough for at least one peer to pull what we wrote.
async function linger(blog) {
  await blog.update()
  console.log('Sharing with peers for 10 seconds...')
  await new Promise((resolve) => setTimeout(resolve, 10000))
}

// The store is locked while the editor runs, so editor commands come in on
// stdin instead of from a second process.
async function editorConsole(blog) {
  const rl = readline.createInterface({ input: process.stdin })
  console.log('Commands: add <commitment>, remove <commitment>, day [YYYY-MM-DD], name <text>, feed. Ctrl+C to stop.')
  rl.on('line', async (line) => {
    const [cmd, arg] = line.trim().split(/\s+/)
    try {
      if (cmd === 'add') await blog.addMember(need(arg, 'commitment'))
      else if (cmd === 'remove') await blog.removeMember(need(arg, 'commitment'))
      else if (cmd === 'day') await blog.setDay(arg)
      else if (cmd === 'name') await blog.setName(line.trim().slice(5))
      else if (cmd === 'feed') return print(await blog.feed())
      else if (cmd) return console.log('Unknown command:', cmd)
      console.log('ok')
    } catch (err) {
      console.log('error:', err.message)
    }
  })
  await new Promise((resolve) => process.once('SIGINT', resolve))
  rl.close()
}

function seed() {
  console.log('Seeding. Ctrl+C to stop.')
  return new Promise((resolve) => process.once('SIGINT', resolve))
}

async function loadMember() {
  const file = join(dir, 'identity.txt')
  try {
    return createMember((await readFile(file, 'utf-8')).trim())
  } catch {
    const member = createMember()
    await writeFile(file, member.export(), { mode: 0o600 })
    return member
  }
}

function blogKey() {
  return b4a.from(need(args[0], 'blog key'), 'hex')
}

function minute() {
  return new Date().toISOString().slice(0, 16) + 'Z'
}

function need(value, name) {
  if (!value) throw new Error(`missing ${name}\n\n${USAGE}`)
  return value
}

function print(value) {
  console.log(JSON.stringify(value, null, 2))
}
