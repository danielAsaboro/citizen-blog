import { describe, expect, test } from 'vitest'
import { CONNECTING_MS, clockTicked, joinBlog, joinErrorDismissed, peerUpdated, previewForced, readStatus, refreshFeed } from '../src/store'
import { NOT_A_KEY } from '../src/store/convert'
import { selectConnecting } from '../src/store/selectors'
import { previewStore, sessionStore } from '../src/store/testing'
import { KEY, message, setup } from './fakes'

const session = () => sessionStore.getState()

describe('joining a blog', () => {
  test('a malformed key is refused without asking the peer', async () => {
    const { peer } = setup({}, { now: () => 1000 })
    expect(await joinBlog('not-a-key')).toBe(false)
    expect(session().joinError).toBe(NOT_A_KEY)
    expect(session().joinedAt).toBe(0)
    expect(peer.calls).toEqual([])
  })

  test('a good key joins and reads as connecting until peers arrive', async () => {
    let t = 100_000
    const { peer } = setup({ join: () => undefined }, { now: () => t })
    expect(await joinBlog(KEY)).toBe(true)
    expect(peer.calls).toEqual([{ cmd: 'join', args: { key: KEY } }])
    expect(session().joinError).toBe(null)
    expect(session().joinedAt).toBe(100_000)
    expect(readStatus().network).toBe('connecting')

    t += CONNECTING_MS
    clockTicked(t)
    expect(readStatus().network).toBe('offline')

    peerUpdated(message({ peers: 3 }))
    expect(readStatus().network).toBe('online')
    expect(readStatus().peers).toBe(3)
  })

  test('a peer error becomes a sentence, and clears on the next try', async () => {
    let fail = true
    setup({ join: () => (fail ? Promise.reject(new Error('Error: not a member of this group')) : undefined) })
    await joinBlog(KEY)
    expect(session().joinError).toBe('An editor hasn’t added your member key to this blog yet.')

    joinErrorDismissed()
    expect(session().joinError).toBe(null)

    await joinBlog(KEY)
    fail = false
    const pending = joinBlog(KEY)
    expect(session().joinError).toBe(null)
    await pending
    expect(session().joinError).toBe(null)
  })

  test('refresh drops forced network and feed states and looks again', async () => {
    const { peer } = setup({ refresh: () => Promise.reject(new Error('offline')) }, { now: () => 777 })
    previewForced({ network: 'offline', feed: 'error', membership: 'removed' })
    await expect(refreshFeed()).resolves.toBeUndefined()
    expect(peer.calls.map((c) => c.cmd)).toEqual(['refresh'])
    expect(previewStore.getState()).toEqual({ membership: 'removed' })
    expect(session().joinedAt).toBe(777)
  })

  test('a clock tick changes "connecting" only when the window closes', () => {
    let t = 50_000
    setup({}, { now: () => t })
    sessionStore.setState({ joinedAt: t })
    const seen: boolean[] = []
    const stop = sessionStore.subscribe((s, prev) => {
      if (selectConnecting(s) !== selectConnecting(prev)) seen.push(selectConnecting(s))
    })
    for (let i = 1; i <= 5; i++) clockTicked((t += CONNECTING_MS / 4))
    stop()
    expect(seen).toEqual([false])
  })
})
