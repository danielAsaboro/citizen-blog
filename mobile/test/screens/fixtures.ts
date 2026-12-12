// What peer.mjs would send for a small Lagos blog: two reports about Ada Obi,
// built on the store tests' own records (test/fakes.ts), at a fixed hour so
// relative times can be read off the fake clock.

import type { PeerMessage } from '../../src/store'
import type { PeerPost } from '../../src/store/feed'
import { KEY, message, post } from '../fakes'

export { KEY }

export const COMMITMENT = '1234567890'.repeat(7)

// The seeder stamps each post with its hour; the fake clock starts 3 minutes on
export const POSTED = '2026-12-11T09Z'
export const NOW = Date.parse('2026-12-11T09:03:00Z')

// By another member, so this device can vote on it
export const roadContract = post(1, {
  id: 'post-road',
  author: 'p3',
  at: POSTED,
  body: {
    politician: { slug: 'ada-obi', name: 'Ada Obi', office: 'Governor' },
    title: 'Road contract paid twice',
    claims: [
      {
        kind: 'contract',
        amount: 450_000_000,
        currency: 'NGN',
        date: '2026-11-30',
        source: { url: 'https://example.org/road.pdf' }
      }
    ]
  }
})

export const clinic = post(0, {
  id: 'post-clinic',
  author: null,
  mode: 'burner',
  status: 'confirmed',
  at: POSTED,
  body: {
    politician: { slug: 'ada-obi', name: 'Ada Obi', office: 'Governor' },
    title: 'Clinic budget spent on cars',
    claims: [
      {
        kind: 'budget',
        amount: 8_500_000,
        currency: 'NGN',
        date: '2026-11-02',
        source: { url: 'https://example.org/budget.pdf' }
      }
    ]
  },
  voteList: [{ pseudonym: 'p2', stance: 'confirm', weight: 1, note: '', at: POSTED }]
})

const adaObi = {
  slug: 'ada-obi',
  name: 'Ada Obi',
  posts: 2,
  reported: { NGN: { contract: 450_000_000, budget: 8_500_000 } },
  confirmed: { NGN: {} }
}

// A blog this device is a member of, with both reports, seen from two peers
export function blog(
  over: Partial<PeerMessage> = {},
  posts: PeerPost[] = [roadContract, clinic]
): PeerMessage {
  return message(
    { name: 'Lagos Ledger', ...over },
    { full: true, version: 1, posts, politicians: [adaObi] }
  )
}

// Only what changed since the last state, as peer.mjs sends after a sync
export function changed(over: Partial<PeerMessage>, posts: PeerPost[], version = 2): PeerMessage {
  return message(
    { name: 'Lagos Ledger', ...over },
    { full: false, version, posts, politicians: [] }
  )
}

export { post }
