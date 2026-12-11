import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'
import type { Draft } from '../src/data/types'
import { castVote, overridesSet, peerUpdated, publishPost, resetProving, selectOverridden, selectProving } from '../src/store'
import { NO_PEERS } from '../src/store/convert'
import { PROOF_MS } from '../src/store/proving'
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

beforeEach(() => {
  vi.useFakeTimers()
})
afterEach(() => {
  vi.useRealTimers()
})

describe('proving and sending', () => {
  test('a vote goes idle, proving with a growing bar, then done', async () => {
    const call = deferred<void>()
    const { store, peer } = setup({ vote: () => call.promise })
    expect(selectProving(store.getState())).toEqual({ phase: 'idle' })

    const run = store.dispatch(castVote({ id: 'post-1', stance: 'confirm', note: '  checked the gazette ' }))
    expect(selectProving(store.getState())).toEqual({ phase: 'proving', progress: 0 })

    await vi.advanceTimersByTimeAsync(PROOF_MS / 2)
    const half = selectProving(store.getState())
    expect(half.phase === 'proving' && half.progress).toBeCloseTo(0.5, 1)

    await vi.advanceTimersByTimeAsync(PROOF_MS * 2)
    expect(selectProving(store.getState())).toEqual({ phase: 'proving', progress: 0.95 })

    call.resolve()
    await run
    expect(selectProving(store.getState())).toEqual({ phase: 'done' })
    expect(peer.calls).toEqual([{ cmd: 'vote', args: { post: 'post-1', stance: 'confirm', note: 'checked the gazette' } }])
    expect(vi.getTimerCount()).toBe(0)

    store.dispatch(resetProving())
    expect(selectProving(store.getState())).toEqual({ phase: 'idle' })
  })

  test('a refused proof fails with a sentence, and a retry starts over', async () => {
    let fail = true
    const { store } = setup({ vote: () => (fail ? Promise.reject(new Error('no proof: day yet not opened')) : undefined) })
    await store.dispatch(castVote({ id: 'post-1', stance: 'dispute', note: '' }))
    expect(selectProving(store.getState())).toEqual({ phase: 'failed', reason: 'The editors haven’t opened today yet, so anonymous posts are paused.' })

    fail = false
    const retry = store.dispatch(castVote({ id: 'post-1', stance: 'dispute', note: '' }))
    expect(selectProving(store.getState())).toEqual({ phase: 'proving', progress: 0 })
    await retry
    expect(selectProving(store.getState())).toEqual({ phase: 'done' })
  })

  test('a run that ends after the card was dismissed does not bring it back', async () => {
    const call = deferred<void>()
    const { store } = setup({ vote: () => call.promise })
    const run = store.dispatch(castVote({ id: 'post-1', stance: 'confirm', note: '' }))
    store.dispatch(resetProving())
    await vi.advanceTimersByTimeAsync(1000)
    call.resolve()
    await run
    expect(selectProving(store.getState())).toEqual({ phase: 'idle' })
  })

  test('the preview page can make the next send fail once', async () => {
    const { store, peer } = setup({ post: () => ({ id: 'new-post' }) })
    store.dispatch(peerUpdated(message()))
    store.dispatch(overridesSet({ failNext: true }))

    const res = await store.dispatch(publishPost(draft))
    expect(res.payload).toBe(NO_PEERS)
    expect(selectProving(store.getState())).toEqual({ phase: 'failed', reason: NO_PEERS })
    expect(peer.calls).toEqual([])
    expect(selectOverridden(store.getState())).toBe(false)

    const again = await store.dispatch(publishPost(draft))
    expect(again.payload).toBe('new-post')
    expect(selectProving(store.getState())).toEqual({ phase: 'done' })
  })
})

describe('posting', () => {
  test('a draft becomes a post body in kobo with a trimmed source', async () => {
    const { store, peer, confirms } = setup({ post: () => ({ id: 'abc' }) })
    store.dispatch(peerUpdated(message()))
    const res = await store.dispatch(publishPost(draft))
    expect(publishPost.fulfilled.match(res) && res.payload).toBe('abc')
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
    const { store, peer } = setup({ post: () => ({ id: 'abc' }) }, { confirmSmallGroup: async () => false })
    store.dispatch(peerUpdated(message({ members: 3 })))
    const res = await store.dispatch(publishPost({ ...draft, mode: 'burner' }))
    expect(publishPost.rejected.match(res) && res.meta.condition).toBe(true)
    expect(peer.calls).toEqual([])
    expect(selectProving(store.getState())).toEqual({ phase: 'idle' })
  })

  test('posting anyway tells the peer the author accepted a small group', async () => {
    const { store, peer, confirms } = setup({ post: () => ({ id: 'abc' }) })
    store.dispatch(peerUpdated(message({ members: 3 })))
    await store.dispatch(publishPost({ ...draft, mode: 'burner' }))
    expect(confirms).toEqual([3])
    expect(peer.calls[0].args).toMatchObject({ mode: 'burner', allowSmallGroup: true })
    expect(selectProving(store.getState())).toEqual({ phase: 'done' })
  })
})
