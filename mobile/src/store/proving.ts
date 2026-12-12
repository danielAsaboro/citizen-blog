// A post or vote is proved (a Semaphore proof, a few seconds on an iPad) and
// then sent. The phases drive the progress card. Each run carries its own id
// and the store remembers the current one, so a run that finishes after the
// card was dismissed (or after a newer run began) can't change the card.
// The bar's timer and the prover itself (native or WebView, in peer.tsx) are
// handles and never enter state.
import type { Draft, Proving, Stance } from '../data/types'
import { NO_PEERS, reason, toPostBody } from './convert'
import { namedStore } from './dev'
import { feedStore } from './feed'
import { failNextConsumed } from './preview'
import { services } from './services'

// A pseudonym proof takes about this long on an iPad. Only drives the bar.
export const PROOF_MS = 7000
const TICK_MS = 200
// An anonymous post hides its author among fewer members than this: ask first.
export const SMALL_GROUP = 5

export type ProvingState = { current: Proving; run: number | null }

export const initialProving = (): ProvingState => ({ current: { phase: 'idle' }, run: null })

export const provingStore = namedStore<ProvingState>('citizen-blog/proving', initialProving)

const { setState } = provingStore

export type Sent<T> = { ok: true; value: T } | { ok: false; reason: string }

let lastRun = 0

// Applies a run's event only while that run still owns the card.
function forRun(run: number, current: Proving, name: string) {
  setState((s) => (s.run === run ? { current } : s), false, name)
}

// The worklet proves and sends in one call, so the bar is an estimate from the
// clock, held short of full until the call returns.
async function proveAndSend<T>(send: () => Promise<T>): Promise<Sent<T>> {
  const { now } = services()
  const run = ++lastRun
  setState({ run, current: { phase: 'proving', progress: 0 } }, false, 'provingStarted')
  const t0 = now()
  const timer = setInterval(() => {
    setState(
      (s) => (s.run === run && s.current.phase === 'proving' ? { current: { phase: 'proving', progress: Math.min(0.95, (now() - t0) / PROOF_MS) } } : s),
      false,
      'provingTicked'
    )
  }, TICK_MS)
  try {
    if (failNextConsumed()) throw new Error(NO_PEERS)
    const value = await send()
    forRun(run, { phase: 'done' }, 'proofSent')
    return { ok: true, value }
  } catch (err) {
    const why = reason(err)
    forRun(run, { phase: 'failed', reason: why }, 'proofFailed')
    return { ok: false, reason: why }
  } finally {
    clearInterval(timer)
  }
}

// The card was closed. Whatever run is still out there no longer owns it.
export function provingDismissed() {
  setState(initialProving(), true, 'provingDismissed')
}

export function castVote({ id, stance, note }: { id: string; stance: Stance; note: string }) {
  return proveAndSend(() => services().peer.call('vote', { post: id, stance, note: note.trim() }).then(() => true))
}

const fewMembers = (draft: Draft) => draft.mode === 'burner' && (feedStore.getState().head?.members ?? 0) < SMALL_GROUP

// A proof hides an anonymous author among the blog's members and no further.
// With very few of them, say so and let the author decide. Declining skips
// the run entirely: no phase change, no call.
export async function publishPost(draft: Draft): Promise<Sent<string> | { ok: false; declined: true }> {
  const allowSmallGroup = fewMembers(draft)
  if (allowSmallGroup && !(await services().confirmSmallGroup(feedStore.getState().head?.members ?? 0))) return { ok: false, declined: true }
  return proveAndSend(() =>
    services()
      .peer.call<{ id: string }>('post', { body: toPostBody(draft), mode: draft.mode, allowSmallGroup })
      .then((res) => res.id)
  )
}
