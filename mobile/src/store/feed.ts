// What the worklet last said about the blog: its header, and the posts and
// politicians as normalized entities. peer.mjs sends either a full set or only
// what changed; setMany swaps in the changed records and leaves the rest
// untouched, so selectors can convert each post once per change.
import { createEntityAdapter, createSlice, type PayloadAction } from '@reduxjs/toolkit'
import type { Claim } from '../data/types'
import { createAppAsyncThunk } from './services'

// What peer.mjs sends as `state`. See readState() there.
export type PeerPost = {
  id: string
  seq: number
  mode: 'pseudonym' | 'burner'
  author: string | null
  score: number
  status: 'open' | 'confirmed' | 'disputed'
  votes: number
  at?: string | null
  body: {
    politician: { slug: string; name: string; office?: string }
    title: string
    text?: string
    postedAt?: string
    claims: { kind: string; amount: number; currency: string; date: string; source: { url?: string; sha256?: string; drive?: string; path?: string; label?: string } }[]
  }
  voteList: { pseudonym: string; stance: 'confirm' | 'dispute'; weight: number; note: string; at: string | null }[]
}

export type PeerPolitician = {
  slug: string
  name: string
  posts: number
  reported: Record<string, Record<string, number>>
  confirmed: Record<string, Record<string, number>>
}

export type PeerHead = {
  key: string
  name: string | null
  members: number
  day: string | null
  peers: number
  synced: string
  membership: 'none' | 'pending' | 'member' | 'removed'
  pseudonym: string | null
  reputation: { pseudonym: string; score: number; posts: number; votes: number } | null
  burnerSlotsLeft: number
}

// One update from the worklet: the header in full, posts and politicians as
// a full set or as just the ones that changed. Null once no blog is open.
export type PeerMessage = PeerHead & {
  changes: { full: boolean; version: number; posts: PeerPost[]; politicians: PeerPolitician[] }
}

// Keyed by feed sequence number, newest first, as the screens list them.
export const postsAdapter = createEntityAdapter({ selectId: (p: PeerPost) => p.seq, sortComparer: (a, b) => b.seq - a.seq })
export const politiciansAdapter = createEntityAdapter({ selectId: (p: PeerPolitician) => p.slug })

export const feedSlice = createSlice({
  name: 'feed',
  initialState: {
    head: null as PeerHead | null,
    posts: postsAdapter.getInitialState(),
    politicians: politiciansAdapter.getInitialState(),
    error: null as string | null
  },
  reducers: {
    peerUpdated(state, action: PayloadAction<PeerMessage | null>) {
      if (!action.payload) {
        state.head = null
        postsAdapter.removeAll(state.posts)
        politiciansAdapter.removeAll(state.politicians)
        return
      }
      const { changes, ...head } = action.payload
      state.head = head
      if (changes.full) {
        postsAdapter.removeAll(state.posts)
        politiciansAdapter.removeAll(state.politicians)
      }
      postsAdapter.setMany(state.posts, changes.posts)
      politiciansAdapter.setMany(state.politicians, changes.politicians.filter(Boolean))
    },
    peerFailed(state, action: PayloadAction<string>) {
      state.error = action.payload
    }
  }
})

export const { peerUpdated, peerFailed } = feedSlice.actions

// A document held in an author's Hyperdrive, fetched from peers and checked
// against the claim's hash. The result goes to the screen, not into state.
export const fetchEvidence = createAppAsyncThunk('feed/evidence', (source: Claim['source'], { extra }) =>
  extra.peer.call<{ found: boolean; path?: string; size?: number }>('evidence', { source })
)
