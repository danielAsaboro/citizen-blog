/* global Bare, BareKit */
// The worklet's entry. It installs error reporting, then loads the peer, so
// even a module that fails to load is reported instead of aborting the app
// with no message. Errors show on screen and go to
// Documents/citizen-blog/errors.log.
import fs from 'bare-fs'

const root = decodeURIComponent(Bare.argv[0].replace(/^file:\/\//, '')).replace(/\/$/, '') + '/citizen-blog'

Bare.on('unhandledRejection', report).on('uncaughtException', report)

try {
  fs.mkdirSync(root, { recursive: true })
  fs.appendFileSync(`${root}/errors.log`, `${new Date().toISOString()} worklet started\n`)
} catch {}

function report(err) {
  const text = `${new Date().toISOString()} ${(err && err.stack) || err}\n`
  try {
    fs.mkdirSync(root, { recursive: true })
    fs.appendFileSync(`${root}/errors.log`, text)
  } catch {}
  const msg = JSON.stringify({ event: 'error', error: String((err && err.message) || err) }) + '\n'
  BareKit.IPC.write(Buffer.from(msg))
}

import('./peer.mjs').catch(report)
