import { describe, expect, test } from 'vitest'
import { clockTicked, peerUpdated, politicianNameOf, previewCleared, previewForced, readStatus } from '../src/store'
import { selectAgo, selectBlog, selectPolitician, selectPoliticians, selectReport, selectReports, selectReportsAbout, selectReputation } from '../src/store/selectors'
import { feedStore, sessionStore } from '../src/store/testing'
import { message, post, setup } from './fakes'

const feed = () => feedStore.getState()

describe('the feed from the worklet', () => {
  test('before any state the feed is loading and empty', () => {
    setup()
    expect(readStatus().feedState).toBe('loading')
    expect(selectReports(feed())).toEqual([])
    expect(selectPoliticians(feed())).toEqual([])
    expect(selectBlog(feed())).toBe(null)
    expect(selectReputation(feed())).toEqual({ pseudonym: '', score: 0, posts: 0, votes: 0 })
  })

  test('a full state lists reports newest first and totals politicians', () => {
    setup()
    peerUpdated(message({ name: null }))
    const f = feed()
    expect(readStatus().feedState).toBe('ready')
    expect(selectBlog(f)).toEqual({ key: expect.any(String), name: 'Untitled blog', members: 12, day: '2026-12-11' })
    expect(selectReports(f).map((r) => r.id)).toEqual(['post-1', 'post-0'])
    expect(selectReports(f)[0]).toMatchObject({ politician: 'ada-obi', postedAt: '2026-12-01T10:00Z', claims: [{ source: { label: 'example.org/doc.pdf' } }] })
    expect(selectPoliticians(f)).toEqual([{ slug: 'ada-obi', name: 'Ada Obi', office: 'Governor', initials: 'AO', posts: 2, reported: 200, confirmed: 0 }])
    expect(selectPolitician(f, 'ada-obi')?.initials).toBe('AO')
    expect(selectReport(f, 'post-0')?.title).toBe('Report 0')
    expect(selectReportsAbout(f, 'ada-obi')).toHaveLength(2)
    expect(selectReputation(f).score).toBe(3)
  })

  test('a change set converts only the posts that changed', () => {
    setup()
    peerUpdated(message())
    const before = selectReports(feed())

    peerUpdated(message({ peers: 5 }, { full: false, version: 2, posts: [post(1, { score: 4, status: 'confirmed' }), post(2)], politicians: [] }))
    const after = selectReports(feed())
    expect(after.map((r) => r.id)).toEqual(['post-2', 'post-1', 'post-0'])
    expect(after[1]).toMatchObject({ score: 4, status: 'confirmed' })
    expect(after[2]).toBe(before[1]) // post-0 untouched: same object
    expect(selectPoliticians(feed())).toHaveLength(1) // kept from the full set
  })

  test('the selectors are memoized across unrelated updates', () => {
    setup()
    peerUpdated(message())
    const reports = selectReports(feed())
    const politicians = selectPoliticians(feed())
    const blog = selectBlog(feed())
    previewForced({ network: 'offline' })
    expect(selectReports(feed())).toBe(reports)
    // A header-only change (peer count) keeps the lists and the blog card.
    peerUpdated(message({ peers: 9 }, { full: false, version: 2, posts: [], politicians: [] }))
    expect(selectReports(feed())).toBe(reports)
    expect(selectPoliticians(feed())).toBe(politicians)
    expect(selectBlog(feed())).toBe(blog)
  })

  test('a full set replaces, and null clears the blog', () => {
    setup()
    peerUpdated(message())
    peerUpdated(message({}, { version: 3, posts: [post(7)] }))
    expect(selectReports(feed()).map((r) => r.id)).toEqual(['post-7'])

    peerUpdated(null)
    expect(selectReports(feed())).toEqual([])
    expect(readStatus().feedState).toBe('loading')
    expect(feed().posts.ids).toEqual([])
  })

  test('preview overrides win over the live state until cleared', () => {
    setup()
    peerUpdated(message({ peers: 0, burnerSlotsLeft: 2 }))
    previewForced({ membership: 'removed', network: 'online', feed: 'error', burnerSlotsLeft: 0 })
    let s = readStatus()
    expect([s.membership, s.network, s.peers, s.feedState, s.burnerSlotsLeft]).toEqual(['removed', 'online', 1, 'error', 0])

    previewCleared()
    s = readStatus()
    expect([s.membership, s.peers, s.feedState, s.burnerSlotsLeft]).toEqual(['member', 0, 'ready', 2])
    expect(s.lastSynced).toBe('2026-12-11T09:00:00.000Z')
  })
})

describe('posts as entities', () => {
  test('ids stay newest first whatever order changes arrive in', () => {
    setup()
    peerUpdated(message({}, { posts: [post(3), post(1)] }))
    peerUpdated(message({}, { full: false, version: 2, posts: [post(0), post(5), post(2)], politicians: [] }))
    expect(feed().posts.ids).toEqual([5, 3, 2, 1, 0])
    peerUpdated(message({}, { full: false, version: 3, posts: [post(3, { score: 9 })], politicians: [] }))
    expect(feed().posts.ids).toEqual([5, 3, 2, 1, 0])
    expect(feed().posts.byId[3].score).toBe(9)
  })

  test('a header-only change keeps the posts and politicians objects', () => {
    setup()
    peerUpdated(message())
    const { posts, politicians } = feed()
    peerUpdated(message({ peers: 4 }, { full: false, version: 2, posts: [], politicians: [] }))
    expect(feed().posts).toBe(posts)
    expect(feed().politicians).toBe(politicians)
    expect(feed().head?.peers).toBe(4)
  })
})

// The feed's rows are memoised (src/report-row.tsx): each gets its Report and a
// name string. A row skips re-rendering only if both stay the same.
describe('report rows', () => {
  const rows = () => {
    const pols = selectPoliticians(feed())
    return selectReports(feed()).map((report) => ({ report, politicianName: politicianNameOf(pols, report.politician) }))
  }

  test('a change to one post leaves every other row’s props as they were', () => {
    setup()
    peerUpdated(message())
    const [newer, older] = rows()
    // The politicians list is rebuilt (post totals changed); the names are not
    peerUpdated(message({}, { full: false, version: 2, posts: [post(1, { score: 4 })], politicians: [] }))
    const after = rows()
    expect(after[0].report).not.toBe(newer.report)
    expect(after[1].report).toBe(older.report)
    expect(after[1].politicianName).toBe(older.politicianName)
    expect(after[1].politicianName).toBe('Ada Obi')
  })

  test('a header-only update leaves every row’s props as they were', () => {
    setup()
    peerUpdated(message())
    const before = rows()
    peerUpdated(message({ peers: 9 }, { full: false, version: 2, posts: [], politicians: [] }))
    rows().forEach((row, i) => {
      expect(row.report).toBe(before[i].report)
      expect(row.politicianName).toBe(before[i].politicianName)
    })
  })
})

// A row's time label follows the store's clock (useAgo). The hook selects the
// label itself, a string, so a tick re-renders the row only when it changes.
describe('a row’s relative time', () => {
  const posted = '2026-12-01T10:00:00Z'
  const at = (iso: string) => {
    clockTicked(Date.parse(iso))
    return selectAgo(sessionStore.getState(), posted)
  }

  test('follows the clock', () => {
    setup()
    expect(at('2026-12-01T10:00:30Z')).toBe('Just now')
    expect(at('2026-12-01T10:05:00Z')).toBe('5 min ago')
    expect(at('2026-12-01T13:00:00Z')).toBe('3 h ago')
    expect(at('2026-12-02T10:00:00Z')).toBe('Yesterday')
  })

  test('stays the same string across ticks inside one label', () => {
    setup()
    const labels = ['10:05:00', '10:05:05', '10:05:10', '10:05:25'].map((t) => at(`2026-12-01T${t}Z`))
    expect(new Set(labels)).toEqual(new Set(['5 min ago']))
    expect(at('2026-12-01T10:06:00Z')).toBe('6 min ago')
  })
})

