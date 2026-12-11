import { describe, expect, test } from 'vitest'
import {
  overridesCleared,
  overridesSet,
  peerUpdated,
  selectBlog,
  selectBurnerSlotsLeft,
  selectFeedState,
  selectLastSynced,
  selectMembership,
  selectPeers,
  selectNetwork,
  selectPoliticians,
  selectReport,
  selectReports,
  selectReportsAbout,
  selectReputation
} from '../src/store'
import { message, post, setup } from './fakes'

describe('the feed from the worklet', () => {
  test('before any state the feed is loading and empty', () => {
    const { store } = setup()
    const s = store.getState()
    expect(selectFeedState(s)).toBe('loading')
    expect(selectReports(s)).toEqual([])
    expect(selectPoliticians(s)).toEqual([])
    expect(selectBlog(s)).toBe(null)
    expect(selectReputation(s)).toEqual({ pseudonym: '', score: 0, posts: 0, votes: 0 })
  })

  test('a full state lists reports newest first and totals politicians', () => {
    const { store } = setup()
    store.dispatch(peerUpdated(message({ name: null })))
    const s = store.getState()
    expect(selectFeedState(s)).toBe('ready')
    expect(selectBlog(s)).toEqual({ key: expect.any(String), name: 'Untitled blog', members: 12, day: '2026-12-11' })
    expect(selectReports(s).map((r) => r.id)).toEqual(['post-1', 'post-0'])
    expect(selectReports(s)[0]).toMatchObject({ politician: 'ada-obi', postedAt: '2026-12-01T10:00Z', claims: [{ source: { label: 'example.org/doc.pdf' } }] })
    expect(selectPoliticians(s)).toEqual([{ slug: 'ada-obi', name: 'Ada Obi', office: 'Governor', initials: 'AO', posts: 2, reported: 200, confirmed: 0 }])
    expect(selectReport(s, 'post-0')?.title).toBe('Report 0')
    expect(selectReportsAbout(s, 'ada-obi')).toHaveLength(2)
    expect(selectReputation(s).score).toBe(3)
  })

  test('a change set converts only the posts that changed', () => {
    const { store } = setup()
    store.dispatch(peerUpdated(message()))
    const before = selectReports(store.getState())

    store.dispatch(peerUpdated(message({ peers: 5 }, { full: false, version: 2, posts: [post(1, { score: 4, status: 'confirmed' }), post(2)], politicians: [] })))
    const after = selectReports(store.getState())
    expect(after.map((r) => r.id)).toEqual(['post-2', 'post-1', 'post-0'])
    expect(after[1]).toMatchObject({ score: 4, status: 'confirmed' })
    expect(after[2]).toBe(before[1]) // post-0 untouched: same object
    expect(selectPoliticians(store.getState())).toHaveLength(1) // kept from the full set
  })

  test('the selectors are memoized across unrelated updates', () => {
    const { store } = setup()
    store.dispatch(peerUpdated(message()))
    const reports = selectReports(store.getState())
    store.dispatch(overridesSet({ network: 'offline' }))
    expect(selectReports(store.getState())).toBe(reports)
  })

  test('a full set replaces, and null clears the blog', () => {
    const { store } = setup()
    store.dispatch(peerUpdated(message()))
    store.dispatch(peerUpdated(message({}, { version: 3, posts: [post(7)] })))
    expect(selectReports(store.getState()).map((r) => r.id)).toEqual(['post-7'])

    store.dispatch(peerUpdated(null))
    expect(selectReports(store.getState())).toEqual([])
    expect(selectFeedState(store.getState())).toBe('loading')
    expect(store.getState().feed.posts.ids).toEqual([])
  })

  test('preview overrides win over the live state until cleared', () => {
    const { store } = setup()
    store.dispatch(peerUpdated(message({ peers: 0, burnerSlotsLeft: 2 })))
    store.dispatch(overridesSet({ membership: 'removed', network: 'online', feed: 'error', burnerSlotsLeft: 0 }))
    let s = store.getState()
    expect([selectMembership(s), selectNetwork(s), selectPeers(s), selectFeedState(s), selectBurnerSlotsLeft(s)]).toEqual(['removed', 'online', 1, 'error', 0])

    store.dispatch(overridesCleared())
    s = store.getState()
    expect([selectMembership(s), selectPeers(s), selectFeedState(s), selectBurnerSlotsLeft(s)]).toEqual(['member', 0, 'ready', 2])
    expect(selectLastSynced(s)).toBe('2026-12-11T09:00:00.000Z')
  })
})
