import { describe, expect, test } from 'vitest'
import { createIdentity, finishOnboarding, leaveBlog, previewForced, readStatus, resetOnboarding, startSession } from '../src/store'
import { selectIdentity, selectOverridden } from '../src/store/selectors'
import { previewStore, sessionStore } from '../src/store/testing'
import { KEY, setup } from './fakes'

const session = () => sessionStore.getState()
const overridden = () => selectOverridden(previewStore.getState())

describe('onboarding', () => {
  test('a first launch starts without identity or blog', async () => {
    setup({ start: () => ({ commitment: null, blog: null }) })
    expect(session().started).toBe(false)
    expect(await startSession()).toBe(true)
    expect(session()).toMatchObject({ started: true, onboarded: false, commitment: null })
    expect(selectIdentity(session())).toBe('none')
    expect(readStatus().membership).toBe('none')
  })

  test('a saved blog key skips onboarding and counts as just joined', async () => {
    setup({ start: () => ({ commitment: '123', blog: KEY }) }, { now: () => 5000 })
    await startSession()
    expect(session()).toMatchObject({ started: true, onboarded: true, commitment: '123', joinedAt: 5000 })
    expect(readStatus().membership).toBe('pending')
  })

  test('a peer that fails to start leaves the app unstarted', async () => {
    setup({ start: () => Promise.reject(new Error('worklet crashed')) })
    expect(await startSession()).toBe(false)
    expect(session().started).toBe(false)
  })

  test('creating an identity goes none, creating, ready', async () => {
    let finish!: (v: { commitment: string }) => void
    setup({ createIdentity: () => new Promise((r) => (finish = r)) })
    expect(selectIdentity(session())).toBe('none')
    const run = createIdentity()
    expect(selectIdentity(session())).toBe('creating')
    finish({ commitment: '42' })
    expect(await run).toBe(true)
    expect(selectIdentity(session())).toBe('ready')
    expect(session().commitment).toBe('42')
  })

  test('a failed identity is no longer creating', async () => {
    setup({ createIdentity: () => Promise.reject(new Error('disk full')) })
    expect(await createIdentity()).toBe(false)
    expect(selectIdentity(session())).toBe('none')
  })

  test('finishing, replaying and leaving', async () => {
    const { peer } = setup({ leave: () => undefined })
    finishOnboarding()
    expect(session().onboarded).toBe(true)

    previewForced({ network: 'offline' })
    sessionStore.setState({ joinError: 'stale' })
    resetOnboarding()
    expect(session()).toMatchObject({ onboarded: false, joinError: null })
    expect(overridden()).toBe(false)

    finishOnboarding()
    previewForced({ feed: 'error' })
    expect(await leaveBlog()).toBe(true)
    expect(peer.calls.map((c) => c.cmd)).toEqual(['leave'])
    expect(session().onboarded).toBe(false)
    expect(overridden()).toBe(false)
  })

  test('a refused leave keeps the reader where they were', async () => {
    setup({ leave: () => Promise.reject(new Error('busy')) })
    finishOnboarding()
    previewForced({ feed: 'error' })
    expect(await leaveBlog()).toBe(false)
    expect(session().onboarded).toBe(true)
    expect(overridden()).toBe(true)
  })
})
