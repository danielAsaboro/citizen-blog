// App state, driven by the peer in the Bare worklet (see peer.tsx and
// peer.mjs). The screens only see the shapes in types.ts.
//
// The "Preview app states" page can still force any state on top of the live
// one (set()), so every loading, failed and removed state can be reviewed
// without staging it on the network. clearOverrides() goes back to live.
import { createContext, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { Alert } from 'react-native'
import { usePeer, type PeerPost, type PeerState } from './peer'

function confirmSmallGroup(members: number) {
  return new Promise<boolean>((resolve) =>
    Alert.alert(
      'This blog is very small',
      `Only ${members} ${members === 1 ? 'member has' : 'members have'} joined. An anonymous post from so few is easy to trace back to you. Wait until more people have joined, or post knowing that.`,
      [
        { text: 'Don’t post', style: 'cancel', onPress: () => resolve(false) },
        { text: 'Post anyway', style: 'destructive', onPress: () => resolve(true) }
      ],
      { cancelable: false }
    )
  )
}
import type { Claim, LoadState, Membership, Network, Politician, Proving, Report, Reputation, Stance } from './types'

export type Draft = {
  politician: Politician | null
  newPolitician: string
  title: string
  text: string
  kind: Claim['kind']
  amount: string
  date: string
  source: string
  mode: 'pseudonym' | 'burner'
}

export type Blog = { key: string; name: string; members: number; day: string | null }

type Overrides = Partial<{
  membership: Membership
  network: Network
  feed: LoadState
  burnerSlotsLeft: number
  failNext: boolean
}>

type Store = {
  started: boolean
  onboarded: boolean
  identity: 'none' | 'creating' | 'ready'
  commitment: string | null
  pseudonym: string | null
  blog: Blog | null
  membership: Membership
  network: Network
  feed: LoadState
  peers: number
  lastSynced: string
  reports: Report[]
  politicians: Politician[]
  reputation: Reputation
  burnerSlotsLeft: number
  proving: Proving
  joinError: string | null
  overridden: boolean

  createIdentity(): void
  join(key: string): void
  finishOnboarding(): void
  leave(): void
  vote(id: string, stance: Stance, note: string): Promise<boolean>
  post(draft: Draft): Promise<string | null>
  resetProving(): void
  evidence(source: Claim['source']): Promise<{ found: boolean; path?: string; size?: number }>
  refresh(): void
  set(patch: Overrides & { joinError?: string | null; onboarded?: boolean }): void
  clearOverrides(): void
  resetOnboarding(): void
}

const Ctx = createContext<Store | null>(null)

export function useStore() {
  const s = useContext(Ctx)
  if (!s) throw new Error('useStore outside StoreProvider')
  return s
}

// How long after joining an empty peer list still reads as "finding peers".
const CONNECTING_MS = 20000
// A pseudonym proof takes about this long on an iPad. Only drives the bar.
const PROOF_MS = 7000

export function StoreProvider({ children }: { children: ReactNode }) {
  const peer = usePeer(toReport)
  const [started, setStarted] = useState(false)
  const [onboarded, setOnboarded] = useState(false)
  const [commitment, setCommitment] = useState<string | null>(null)
  const [creating, setCreating] = useState(false)
  const [joinedAt, setJoinedAt] = useState(0)
  const [joinError, setJoinError] = useState<string | null>(null)
  const [proving, setProving] = useState<Proving>({ phase: 'idle' })
  const [overrides, setOverrides] = useState<Overrides>({})
  const [now, setNow] = useState(Date.now())
  const ticker = useRef<ReturnType<typeof setInterval> | null>(null)

  // Reopen where the person left off: a saved key skips onboarding.
  useEffect(() => {
    if (!peer.ready) return
    peer.call('start').then((s) => {
      setCommitment(s.commitment)
      if (s.blog) {
        setJoinedAt(Date.now())
        setOnboarded(true)
      }
      setStarted(true)
    })
  }, [peer.ready])

  // Re-evaluates "connecting" against the clock.
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 5000)
    return () => clearInterval(t)
  }, [])

  const live = peer.state
  const blog = live ? { key: live.key, name: live.name || 'Untitled blog', members: live.members, day: live.day } : null
  const politicians = useMemo(() => (live ? toPoliticians(live) : []), [live])
  const reports = live ? peer.reports : []

  const livePeers = live?.peers ?? 0
  const liveNetwork: Network = livePeers > 0 ? 'online' : now - joinedAt < CONNECTING_MS ? 'connecting' : 'offline'
  const network = overrides.network ?? liveNetwork
  const peers = overrides.network ? (overrides.network === 'online' ? Math.max(livePeers, 1) : 0) : livePeers
  const feed: LoadState = overrides.feed ?? (live ? 'ready' : 'loading')
  const membership: Membership = overrides.membership ?? live?.membership ?? (commitment ? 'pending' : 'none')
  const pseudonym = live?.pseudonym ?? null
  const reputation: Reputation = live?.reputation ?? { pseudonym: pseudonym ?? '', score: 0, posts: 0, votes: 0 }

  function startBar() {
    const t0 = Date.now()
    setProving({ phase: 'proving', progress: 0 })
    ticker.current = setInterval(() => {
      const progress = Math.min(0.95, (Date.now() - t0) / PROOF_MS)
      setProving({ phase: 'proving', progress })
    }, 200)
  }

  function stopBar() {
    if (ticker.current) clearInterval(ticker.current)
    ticker.current = null
  }

  async function write<T>(run: () => Promise<T>): Promise<T | null> {
    startBar()
    try {
      if (overrides.failNext) {
        setOverrides((o) => ({ ...o, failNext: false }))
        throw new Error('No peers are connected, so the post stayed on this device. It will send when one connects.')
      }
      const result = await run()
      stopBar()
      setProving({ phase: 'sending' })
      setProving({ phase: 'done' })
      return result
    } catch (err: any) {
      stopBar()
      setProving({ phase: 'failed', reason: reason(err) })
      return null
    }
  }

  const store: Store = {
    started,
    onboarded,
    identity: commitment ? 'ready' : creating ? 'creating' : 'none',
    commitment,
    pseudonym,
    blog,
    membership,
    network,
    feed,
    peers,
    lastSynced: live?.synced ?? new Date(now).toISOString(),
    reports,
    politicians,
    reputation,
    burnerSlotsLeft: overrides.burnerSlotsLeft ?? live?.burnerSlotsLeft ?? 3,
    proving,
    joinError,
    overridden: Object.keys(overrides).length > 0,

    async createIdentity() {
      setCreating(true)
      try {
        const { commitment } = await peer.call('createIdentity')
        setCommitment(commitment)
      } finally {
        setCreating(false)
      }
    },

    async join(key) {
      setJoinError(null)
      if (!/^[0-9a-f]{64}$/.test(key)) {
        setJoinError('That isn’t a blog key. A key is 64 letters and numbers, from a link or a QR code an editor shares.')
        return
      }
      setJoinedAt(Date.now())
      try {
        await peer.call('join', { key })
      } catch (err: any) {
        setJoinError(reason(err))
      }
    },

    finishOnboarding() {
      setOnboarded(true)
    },

    async leave() {
      await peer.call('leave')
      setOnboarded(false)
      setOverrides({})
    },

    async vote(id, stance, note) {
      const ok = await write(() => peer.call('vote', { post: id, stance, note: note.trim() }))
      return ok !== null
    },

    async post(draft) {
      const amount = Math.round(Number(draft.amount.replace(/[^0-9.]/g, '')) * 100)
      const name = draft.politician?.name ?? draft.newPolitician.split(',')[0].trim()
      const office = draft.politician?.office ?? draft.newPolitician.split(',').slice(1).join(',').trim()
      const slug = draft.politician?.slug ?? slugOf(name)
      const url = draft.source.trim()
      const body = {
        politician: { slug, name, ...(office ? { office } : {}) },
        title: draft.title.trim(),
        ...(draft.text.trim() ? { text: draft.text.trim() } : {}),
        claims: [{ kind: draft.kind, amount, currency: 'NGN', date: draft.date, source: { url, label: url.replace(/^https:\/\//, '') } }]
      }
      // A proof hides an anonymous author among the blog's members and no
      // further. With very few of them, say so and let the author decide.
      const few = draft.mode === 'burner' && (live?.members ?? 0) < 5
      if (few && !(await confirmSmallGroup(live?.members ?? 0))) return null
      const res = await write(() => peer.call<{ id: string }>('post', { body, mode: draft.mode, allowSmallGroup: few }))
      return res ? res.id : null
    },

    evidence(source) {
      return peer.call('evidence', { source })
    },

    resetProving() {
      stopBar()
      setProving({ phase: 'idle' })
    },

    async refresh() {
      setJoinedAt(Date.now())
      setOverrides((o) => ({ ...o, network: undefined, feed: undefined }))
      await peer.call('refresh').catch(() => {})
    },

    set(patch) {
      const { joinError: je, onboarded: ob, ...rest } = patch
      if (je !== undefined) setJoinError(je)
      if (ob !== undefined) setOnboarded(ob)
      if (Object.keys(rest).length) setOverrides((o) => ({ ...o, ...rest }))
    },

    clearOverrides() {
      setOverrides({})
    },

    // Shows onboarding again without touching the key or the joined blog.
    resetOnboarding() {
      setOnboarded(false)
      setOverrides({})
      setJoinError(null)
    }
  }

  const value = useMemo(() => store, Object.values(store).filter((v) => typeof v !== 'function'))
  return (
    <Ctx.Provider value={value}>
      {children}
      {peer.prover}
    </Ctx.Provider>
  )
}

export function politicianOf(politicians: Politician[], slug: string) {
  return politicians.find((p) => p.slug === slug)
}

function toReport(p: PeerPost): Report {
  return {
    id: p.id,
    seq: p.seq,
    mode: p.mode,
    author: p.author,
    politician: p.body.politician.slug,
    title: p.body.title,
    text: p.body.text ?? '',
    claims: p.body.claims.map((cl) => ({
      kind: cl.kind as Claim['kind'],
      amount: cl.amount,
      currency: cl.currency as Claim['currency'],
      date: cl.date,
      source: { ...cl.source, label: cl.source.label || (cl.source.url ? cl.source.url.replace(/^https:\/\//, '') : `Document ${cl.source.sha256?.slice(0, 8)}`) }
    })),
    score: p.score,
    status: p.status,
    votes: p.voteList
      .map((v) => ({ pseudonym: v.pseudonym, stance: v.stance, weight: v.weight, note: v.note, at: v.at ? v.at.replace(/Z$/, ':00Z') : '' }))
      .sort((a, b) => b.at.localeCompare(a.at)),
    // Posts handed to a seeder carry its hour stamp (`at`), not the author's clock
    postedAt: (p.body.postedAt || p.at || '').replace(/Z$/, ':00Z')
  }
}

// Totals in naira only; other currencies are kept by the view but not drawn yet.
function toPoliticians(s: PeerState): Politician[] {
  const offices = new Map<string, string>()
  for (const p of s.feed) if (p.body.politician.office) offices.set(p.body.politician.slug, p.body.politician.office)
  const sum = (byKind: Record<string, number> = {}) => Object.values(byKind).reduce((a, b) => a + b, 0)
  return s.politicians.filter(Boolean).map((p) => ({
    slug: p.slug,
    name: p.name,
    office: offices.get(p.slug) ?? '',
    initials: p.name.split(/\s+/).map((w) => w[0]).join('').slice(0, 2).toUpperCase(),
    posts: p.posts,
    reported: sum(p.reported.NGN),
    confirmed: Math.max(0, sum(p.confirmed.NGN))
  }))
}

function slugOf(name: string) {
  return name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 64) || 'unnamed'
}

function reason(err: any) {
  const m = String(err?.message || err)
  if (/not a member/.test(m)) return 'An editor hasn’t added your member key to this blog yet.'
  if (/day yet/.test(m)) return 'The editors haven’t opened today yet, so anonymous posts are paused.'
  if (/no anonymous posts left/.test(m)) return 'You’ve used today’s 3 anonymous posts. They reset tomorrow.'
  return m
}
