import { describe, expect, test } from 'vitest'
import { CONNECTING_MS, clockTicked, joinBlog, joinErrorDismissed, overridesSet, peerUpdated, refreshFeed, selectJoinError, selectNetwork, selectPeers } from '../src/store'
import { NOT_A_KEY } from '../src/store/convert'
import { KEY, message, setup } from './fakes'

describe('joining a blog', () => {
  test('a malformed key is refused without asking the peer', async () => {
    const { store, peer } = setup({}, { now: () => 1000 })
    const res = await store.dispatch(joinBlog('not-a-key'))
    expect(joinBlog.rejected.match(res)).toBe(true)
    expect(selectJoinError(store.getState())).toBe(NOT_A_KEY)
    expect(store.getState().joining.joinedAt).toBe(0)
    expect(peer.calls).toEqual([])
  })

  test('a good key joins and reads as connecting until peers arrive', async () => {
    let t = 100_000
    const { store, peer } = setup({ join: () => undefined }, { now: () => t })
    await store.dispatch(joinBlog(KEY))
    expect(peer.calls).toEqual([{ cmd: 'join', args: { key: KEY } }])
    expect(selectJoinError(store.getState())).toBe(null)
    expect(store.getState().joining.joinedAt).toBe(100_000)
    expect(selectNetwork(store.getState())).toBe('connecting')

    t += CONNECTING_MS
    store.dispatch(clockTicked(t))
    expect(selectNetwork(store.getState())).toBe('offline')

    store.dispatch(peerUpdated(message({ peers: 3 })))
    expect(selectNetwork(store.getState())).toBe('online')
    expect(selectPeers(store.getState())).toBe(3)
  })

  test('a peer error becomes a sentence, and clears on the next try', async () => {
    let fail = true
    const { store } = setup({ join: () => (fail ? Promise.reject(new Error('Error: not a member of this group')) : undefined) })
    await store.dispatch(joinBlog(KEY))
    expect(selectJoinError(store.getState())).toBe('An editor hasn’t added your member key to this blog yet.')

    store.dispatch(joinErrorDismissed())
    expect(selectJoinError(store.getState())).toBe(null)

    await store.dispatch(joinBlog(KEY))
    fail = false
    const pending = store.dispatch(joinBlog(KEY))
    expect(selectJoinError(store.getState())).toBe(null)
    await pending
    expect(selectJoinError(store.getState())).toBe(null)
  })

  test('refresh drops forced network and feed states and looks again', async () => {
    const { store, peer } = setup({ refresh: () => Promise.reject(new Error('offline')) }, { now: () => 777 })
    store.dispatch(overridesSet({ network: 'offline', feed: 'error', membership: 'removed' }))
    const res = await store.dispatch(refreshFeed())
    expect(refreshFeed.fulfilled.match(res)).toBe(true)
    expect(peer.calls.map((c) => c.cmd)).toEqual(['refresh'])
    expect(store.getState().overrides).toEqual({ membership: 'removed' })
    expect(store.getState().joining.joinedAt).toBe(777)
  })
})
