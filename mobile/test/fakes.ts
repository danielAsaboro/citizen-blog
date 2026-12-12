// A fake worklet peer, and fresh stores connected to it, for tests in Node.
import { connect, type PeerMessage, type Services } from '../src/store'
import type { PeerPost } from '../src/store/feed'
import { resetStores } from '../src/store/testing'

export const KEY = 'ab'.repeat(32)

type Handler = (args: any) => unknown

// Answers `call(cmd)` from a table of handlers and records every call.
export function fakePeer(handlers: Record<string, Handler> = {}) {
  const calls: { cmd: string; args: any }[] = []
  return {
    calls,
    handlers,
    async call(cmd: string, args: object = {}): Promise<any> {
      calls.push({ cmd, args })
      const h = handlers[cmd]
      if (!h) throw new Error(`no fake for ${cmd}`)
      return h(args)
    }
  }
}

export function setup(handlers: Record<string, Handler> = {}, opts: Partial<Omit<Services, 'peer'>> = {}) {
  const peer = fakePeer(handlers)
  const confirms: number[] = []
  const services: Services = {
    peer,
    confirmSmallGroup: opts.confirmSmallGroup ?? (async (members) => (confirms.push(members), true)),
    now: opts.now ?? (() => Date.now())
  }
  resetStores()
  connect(services)
  return { peer, confirms, services }
}

export function post(seq: number, over: Partial<PeerPost> = {}): PeerPost {
  return {
    id: `post-${seq}`,
    seq,
    mode: 'pseudonym',
    author: 'p1',
    score: 0,
    status: 'open',
    votes: 0,
    at: '2026-12-01T10Z',
    body: {
      politician: { slug: 'ada-obi', name: 'Ada Obi', office: 'Governor' },
      title: `Report ${seq}`,
      claims: [{ kind: 'contract', amount: 100, currency: 'NGN', date: '2026-11-30', source: { url: 'https://example.org/doc.pdf' } }]
    },
    voteList: [],
    ...over
  }
}

export function message(over: Partial<PeerMessage> = {}, changes: Partial<PeerMessage['changes']> = {}): PeerMessage {
  return {
    key: KEY,
    name: 'Lagos Ledger',
    members: 12,
    day: '2026-12-11',
    peers: 2,
    synced: '2026-12-11T09:00:00.000Z',
    membership: 'member',
    pseudonym: 'p1',
    reputation: { pseudonym: 'p1', score: 3, posts: 1, votes: 2 },
    burnerSlotsLeft: 3,
    ...over,
    changes: {
      full: true,
      version: 1,
      posts: [post(0), post(1)],
      politicians: [{ slug: 'ada-obi', name: 'Ada Obi', posts: 2, reported: { NGN: { contract: 200 } }, confirmed: { NGN: {} } }],
      ...changes
    }
  }
}
