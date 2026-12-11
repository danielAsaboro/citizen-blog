// The shapes the screens draw. They mirror what lib/view.js keeps in the
// Hyperbee view, so wiring the peer back in is a change of data source only.

export type ClaimKind = 'contract' | 'budget' | 'asset' | 'expense' | 'donation'
export type Status = 'open' | 'confirmed' | 'disputed'
export type Stance = 'confirm' | 'dispute'

export type Claim = {
  kind: ClaimKind
  amount: number // whole kobo
  currency: 'NGN' | 'USD'
  date: string // YYYY-MM-DD
  // `drive` and `path`: a copy in the author's Hyperdrive (lib/evidence.js).
  source: { url?: string; sha256?: string; drive?: string; path?: string; label: string }
}

export type Vote = {
  pseudonym: string
  stance: Stance
  weight: number
  note: string
  at: string
}

export type Report = {
  id: string
  seq: number
  mode: 'pseudonym' | 'burner'
  author: string | null
  politician: string // slug
  title: string
  text: string
  claims: Claim[]
  score: number
  status: Status
  votes: Vote[]
  postedAt: string
}

export type Politician = {
  slug: string
  name: string
  office: string
  initials: string
  posts: number
  reported: number // kobo, NGN
  confirmed: number // kobo, NGN
}

export type Reputation = {
  pseudonym: string
  score: number
  posts: number
  votes: number
}

// Where the app is, beyond its data. Every value here is a state some screen draws.
export type Membership = 'none' | 'pending' | 'member' | 'removed'
export type Network = 'connecting' | 'online' | 'offline'
export type LoadState = 'loading' | 'ready' | 'empty' | 'error'
export type Proving = { phase: 'idle' } | { phase: 'proving'; progress: number } | { phase: 'sending' } | { phase: 'done' } | { phase: 'failed'; reason: string }

export type Draft = {
  politician: Politician | null
  newPolitician: string
  title: string
  text: string
  kind: ClaimKind
  amount: string
  date: string
  source: string
  mode: 'pseudonym' | 'burner'
}

export type Blog = { key: string; name: string; members: number; day: string | null }
