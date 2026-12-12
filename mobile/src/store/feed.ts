// What the worklet last said about the blog: its header, and the posts and
// politicians as normalized entities. peer.mjs sends either a full set or only
// what changed; changed records are swapped in and the rest keep their object
// identity, so selectors convert each post once per change.
import type { Claim } from '../data/types'
import { noEntities, setMany, type Entities } from './entities'
import { namedStore } from './dev'
import { services } from './services'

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

export type Feed = {
  head: PeerHead | null
  // Keyed by feed sequence number, newest first, as the screens list them.
  posts: Entities<number, PeerPost>
  politicians: Entities<string, PeerPolitician>
  error: string | null
}

export const initialFeed = (): Feed => ({ head: null, posts: noEntities(), politicians: noEntities(), error: null })

export const feedStore = namedStore<Feed>('citizen-blog/feed', initialFeed)

export const postId = (p: PeerPost) => p.seq
export const newestFirst = (a: PeerPost, b: PeerPost) => b.seq - a.seq
const politicianId = (p: PeerPolitician) => p.slug

export function peerUpdated(msg: PeerMessage | null) {
  feedStore.setState(
    (s) => {
      if (!msg) return { head: null, posts: noEntities(), politicians: noEntities() }
      const { changes, ...head } = msg
      const posts = changes.full ? noEntities<number, PeerPost>() : s.posts
      const politicians = changes.full ? noEntities<string, PeerPolitician>() : s.politicians
      return {
        head,
        posts: setMany(posts, changes.posts, postId, newestFirst),
        politicians: setMany(politicians, changes.politicians.filter(Boolean), politicianId)
      }
    },
    false,
    'peerUpdated'
  )
}

export function peerFailed(error: string) {
  feedStore.setState({ error }, false, 'peerFailed')
}

// A document held in an author's Hyperdrive, fetched from peers and checked
// against the claim's hash. The result goes to the screen, not into state;
// a refused copy rejects.
export function fetchEvidence(source: Claim['source']) {
  return services().peer.call<{ found: boolean; path?: string; size?: number }>('evidence', { source })
}
