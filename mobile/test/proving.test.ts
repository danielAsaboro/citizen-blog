import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'
import type { Draft } from '../src/data/types'
import { castVote, peerUpdated, previewForced, provingDismissed, publishPost } from '../src/store'
import { NO_PEERS } from '../src/store/convert'
import { PROOF_MS } from '../src/store/proving'
import { selectOverridden } from '../src/store/selectors'
import { previewStore, provingStore } from '../src/store/testing'
import { message, setup } from './fakes'

const draft: Draft = {
  politician: null,
  newPolitician: 'Ada Obi, Governor of Lagos',
  title: ' Road contract paid twice ',
  text: '',
  kind: 'contract',
  amount: '₦1,250.50',
  date: '2026-12-01',
  source: ' https://example.org/notice.pdf ',
  mode: 'pseudonym'
}

// A peer call that stays open until the test settles it.
function deferred<T>() {
  let resolve!: (v: T) => void
  let reject!: (e: Error) => void
  const promise = new Promise<T>((res, rej) => ((resolve = res), (reject = rej)))
  return { promise, resolve, reject }
}

const proving = () => provingStore.getState().current

beforeEach(() => {
  vi.useFakeTimers()
})
afterEach(() => {
  vi.useRealTimers()
})

describe('proving and sending', () => {
  test('a vote goes idle, proving with a growing bar, then done', async () => {
    const call = deferred<void>()
    const { peer } = setup({ vote: () => call.promise })
    expect(proving()).toEqual({ phase: 'idle' })

    const run = castVote({ id: 'post-1', stance: 'confirm', note: '  checked the gazette ' })
    expect(proving()).toEqual({ phase: 'proving', progress: 0 })

    await vi.advanceTimersByTimeAsync(PROOF_MS / 2)
    const half = proving()
    expect(half.phase === 'proving' && half.progress).toBeCloseTo(0.5, 1)

    await vi.advanceTimersByTimeAsync(PROOF_MS * 2)
    expect(proving()).toEqual({ phase: 'proving', progress: 0.95 })

    call.resolve()
    await run
    expect(proving()).toEqual({ phase: 'done' })
    expect(peer.calls).toEqual([{ cmd: 'vote', args: { post: 'post-1', stance: 'confirm', note: 'checked the gazette' } }])
    expect(vi.getTimerCount()).toBe(0)

    provingDismissed()
    expect(proving()).toEqual({ phase: 'idle' })
  })

  test('a refused proof fails with a sentence, and a retry starts over', async () => {
    let fail = true
    setup({ vote: () => (fail ? Promise.reject(new Error('no proof: day yet not opened')) : undefined) })
    expect(await castVote({ id: 'post-1', stance: 'dispute', note: '' })).toEqual({ ok: false, reason: 'The editors haven’t opened today yet, so anonymous posts are paused.' })
    expect(proving()).toEqual({ phase: 'failed', reason: 'The editors haven’t opened today yet, so anonymous posts are paused.' })

    fail = false
    const retry = castVote({ id: 'post-1', stance: 'dispute', note: '' })
    expect(proving()).toEqual({ phase: 'proving', progress: 0 })
    await retry
    expect(proving()).toEqual({ phase: 'done' })
  })

  test('a run that ends after the card was dismissed does not bring it back', async () => {
    const call = deferred<void>()
    setup({ vote: () => call.promise })
    const run = castVote({ id: 'post-1', stance: 'confirm', note: '' })
    provingDismissed()
    await vi.advanceTimersByTimeAsync(1000)
    call.resolve()
    await run
    expect(proving()).toEqual({ phase: 'idle' })
  })

  test('a late failure after dismissal does not bring the card back either', async () => {
    const call = deferred<void>()
    setup({ vote: () => call.promise })
    const run = castVote({ id: 'post-1', stance: 'confirm', note: '' })
    provingDismissed()
    call.reject(new Error('no proof: day yet not opened'))
    expect(await run).toMatchObject({ ok: false })
    expect(proving()).toEqual({ phase: 'idle' })
  })

  test('the bar stops moving once the card is dismissed', async () => {
    const call = deferred<void>()
    setup({ vote: () => call.promise })
    const run = castVote({ id: 'post-1', stance: 'confirm', note: '' })
    await vi.advanceTimersByTimeAsync(1000)
    provingDismissed()
    await vi.advanceTimersByTimeAsync(2000)
    expect(proving()).toEqual({ phase: 'idle' })
    expect(provingStore.getState().run).toBe(null)
    call.resolve()
    await run
    expect(vi.getTimerCount()).toBe(0)
  })

  test('an older run that ends late leaves the newer run in charge', async () => {
    const first = deferred<void>()
    const second = deferred<void>()
    const calls = [first, second]
    setup({ vote: () => calls.shift()!.promise })
    const a = castVote({ id: 'post-1', stance: 'confirm', note: '' })
    provingDismissed()
    const b = castVote({ id: 'post-2', stance: 'dispute', note: '' })
    await vi.advanceTimersByTimeAsync(PROOF_MS / 2)

    first.resolve()
    await a
    const mid = proving()
    expect(mid.phase === 'proving' && mid.progress).toBeCloseTo(0.5, 1)

    second.reject(new Error('Error: not a member of this group'))
    await b
    expect(proving()).toEqual({ phase: 'failed', reason: 'An editor hasn’t added your member key to this blog yet.' })
    expect(vi.getTimerCount()).toBe(0)
  })

  test('the preview page can make the next send fail once', async () => {
    const { peer } = setup({ post: () => ({ id: 'new-post' }) })
    peerUpdated(message())
    previewForced({ failNext: true })

    const res = await publishPost(draft)
    expect(res).toEqual({ ok: false, reason: NO_PEERS })
    expect(proving()).toEqual({ phase: 'failed', reason: NO_PEERS })
    expect(peer.calls).toEqual([])
    expect(selectOverridden(previewStore.getState())).toBe(false)

    const again = await publishPost(draft)
    expect(again).toEqual({ ok: true, value: 'new-post' })
    expect(proving()).toEqual({ phase: 'done' })
  })
})

describe('posting', () => {
  test('a draft becomes a post body in kobo with a trimmed source', async () => {
    const { peer, confirms } = setup({ post: () => ({ id: 'abc' }) })
    peerUpdated(message())
    const res = await publishPost(draft)
    expect(res).toEqual({ ok: true, value: 'abc' })
    expect(confirms).toEqual([])
    expect(peer.calls).toEqual([
      {
        cmd: 'post',
        args: {
          mode: 'pseudonym',
          allowSmallGroup: false,
          body: {
            politician: { slug: 'ada-obi', name: 'Ada Obi', office: 'Governor of Lagos' },
            title: 'Road contract paid twice',
            claims: [{ kind: 'contract', amount: 125050, currency: 'NGN', date: '2026-12-01', source: { url: 'https://example.org/notice.pdf', label: 'example.org/notice.pdf' } }]
          }
        }
      }
    ])
  })

  test('an anonymous post in a tiny blog asks first, and declining sends nothing', async () => {
    const { peer } = setup({ post: () => ({ id: 'abc' }) }, { confirmSmallGroup: async () => false })
    peerUpdated(message({ members: 3 }))
    const res = await publishPost({ ...draft, mode: 'burner' })
    expect(res).toEqual({ ok: false, declined: true })
    expect(peer.calls).toEqual([])
    expect(proving()).toEqual({ phase: 'idle' })
  })

  test('a post body that cannot be built fails the run instead of throwing', async () => {
    const { peer } = setup({ post: () => ({ id: 'abc' }) })
    peerUpdated(message())
    const res = await publishPost({ ...draft, newPolitician: undefined as unknown as string })
    expect(res.ok).toBe(false)
    expect(proving().phase).toBe('failed')
    expect(peer.calls).toEqual([])
  })

  test('a pseudonymous post in a tiny blog does not ask', async () => {
    const { peer, confirms } = setup({ post: () => ({ id: 'abc' }) })
    peerUpdated(message({ members: 2 }))
    await publishPost(draft)
    expect(confirms).toEqual([])
    expect(peer.calls[0].args).toMatchObject({ mode: 'pseudonym', allowSmallGroup: false })
  })

  test('posting anyway tells the peer the author accepted a small group', async () => {
    const { peer, confirms } = setup({ post: () => ({ id: 'abc' }) })
    peerUpdated(message({ members: 3 }))
    await publishPost({ ...draft, mode: 'burner' })
    expect(confirms).toEqual([3])
    expect(peer.calls[0].args).toMatchObject({ mode: 'burner', allowSmallGroup: true })
    expect(proving()).toEqual({ phase: 'done' })
  })
})
