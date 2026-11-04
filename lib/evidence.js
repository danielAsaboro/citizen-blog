// The documents behind a claim: a contract PDF, a gazette page, a photo of a
// half-built road. They live in a Hyperdrive the author writes, next to their
// Autobase writer on the same Corestore, so the stream that carries the blog
// also carries the drives.
//
// A claim cites a file as { sha256, drive, path }. The log only holds that
// pointer; the bytes stay in the drive and a reader fetches them sparsely,
// one file at a time, when someone opens the source. Whoever fetched a file
// keeps its blocks and seeds them, so a document outlives its author's phone
// the same way a post does. The SHA-256 is checked on every read, so a drive
// owner can't swap the document under a claim (Hyperdrive is mutable).
//
// Pseudonym posts share one drive per pseudonym (already linkable). Each
// burner post gets its own drive on its own namespace, so the drive key
// doesn't link burners to each other or to the pseudonym.

import Hyperdrive from 'hyperdrive'
import { sha256 } from '@noble/hashes/sha256'
import b4a from 'b4a'

export const MAX_FILE = 25 * 1024 * 1024

export function evidencePath(hash) {
  return '/evidence/' + hash
}

export function openDrive(store, key = null) {
  return new Hyperdrive(store, key)
}

// Writes the file and returns the claim source that points at it. Same bytes,
// same path, so attaching a document twice stores it once.
export async function attach(drive, bytes, { label } = {}) {
  if (bytes.byteLength > MAX_FILE) throw new Error('evidence files are up to 25 MB')
  await drive.ready()
  const hash = b4a.toString(sha256(bytes), 'hex')
  const path = evidencePath(hash)
  if (!(await drive.entry(path))) await drive.put(path, b4a.from(bytes))
  return { sha256: hash, drive: b4a.toString(drive.key, 'hex'), path, ...(label ? { label } : {}) }
}

// Fetches one cited file from whoever has it and checks it is the document
// the claim names. Downloads only this file's blocks. Returns null if no peer
// has it within `timeout`.
export async function fetchEvidence(store, source, { timeout = 15000 } = {}) {
  const drive = openDrive(store, b4a.from(source.drive, 'hex'))
  try {
    await drive.ready()
    // Read the newest version a peer has, so a swapped file is caught here
    // rather than served from an older version that still matches.
    await drive.core.update({ wait: true })
    const bytes = await drive.get(source.path, { wait: true, timeout })
    if (!bytes) return null
    const got = b4a.toString(sha256(bytes), 'hex')
    if (got !== source.sha256) throw new Error('evidence does not match the claim: the file was changed after posting')
    return bytes
  } catch (err) {
    if (err.code === 'REQUEST_TIMEOUT' || err.code === 'SNAPSHOT_NOT_AVAILABLE') return null
    throw err
  } finally {
    await drive.close()
  }
}

// Seeders keep every cited document, so files outlive their authors' phones.
// drive.download(path) fetches just that file's blocks and keeps them; the
// SHA-256 is still checked on every read, here and by whoever reads from us.
export async function mirrorEvidence(store, posts) {
  let kept = 0
  for (const post of posts) {
    for (const { source } of post.body.claims) {
      if (!source.drive) continue
      try {
        if (await fetchEvidence(store, source, { timeout: 10000 })) kept++
      } catch {}
    }
  }
  return kept
}
