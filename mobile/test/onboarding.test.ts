import { describe, expect, test } from 'vitest'
import { createIdentity, finishOnboarding, leaveBlog, overridesSet, resetOnboarding, selectIdentity, selectMembership, selectOverridden, startSession } from '../src/store'
import { KEY, setup } from './fakes'

describe('onboarding', () => {
  test('a first launch starts without identity or blog', async () => {
    const { store } = setup({ start: () => ({ commitment: null, blog: null }) })
    expect(store.getState().session.started).toBe(false)
    await store.dispatch(startSession())
    const s = store.getState()
    expect(s.session).toMatchObject({ started: true, onboarded: false, commitment: null })
    expect(selectIdentity(s)).toBe('none')
    expect(selectMembership(s)).toBe('none')
  })

  test('a saved blog key skips onboarding and counts as just joined', async () => {
    const { store } = setup({ start: () => ({ commitment: '123', blog: KEY }) }, { now: () => 5000 })
    await store.dispatch(startSession())
    const s = store.getState()
    expect(s.session).toMatchObject({ started: true, onboarded: true, commitment: '123' })
    expect(s.joining.joinedAt).toBe(5000)
    expect(selectMembership(s)).toBe('pending')
  })

  test('creating an identity goes none, creating, ready', async () => {
    let finish!: (v: { commitment: string }) => void
    const { store } = setup({ createIdentity: () => new Promise((r) => (finish = r)) })
    expect(selectIdentity(store.getState())).toBe('none')
    const run = store.dispatch(createIdentity())
    expect(selectIdentity(store.getState())).toBe('creating')
    finish({ commitment: '42' })
    await run
    expect(selectIdentity(store.getState())).toBe('ready')
    expect(store.getState().session.commitment).toBe('42')
  })

  test('a failed identity is no longer creating', async () => {
    const { store } = setup({ createIdentity: () => Promise.reject(new Error('disk full')) })
    const res = await store.dispatch(createIdentity())
    expect(createIdentity.rejected.match(res)).toBe(true)
    expect(selectIdentity(store.getState())).toBe('none')
  })

  test('finishing, replaying and leaving', async () => {
    const { store, peer } = setup({ leave: () => undefined })
    store.dispatch(finishOnboarding())
    expect(store.getState().session.onboarded).toBe(true)

    store.dispatch(overridesSet({ network: 'offline' }))
    store.dispatch(resetOnboarding())
    expect(store.getState().session.onboarded).toBe(false)
    expect(selectOverridden(store.getState())).toBe(false)

    store.dispatch(finishOnboarding())
    store.dispatch(overridesSet({ feed: 'error' }))
    await store.dispatch(leaveBlog())
    expect(peer.calls.map((c) => c.cmd)).toEqual(['leave'])
    expect(store.getState().session.onboarded).toBe(false)
    expect(selectOverridden(store.getState())).toBe(false)
  })
})
