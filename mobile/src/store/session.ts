// This device: has the peer answered yet, is there a member identity, has the
// person finished onboarding, and when the app last went looking for peers
// (an empty peer list reads as "connecting" for a while after that). The
// coarse clock lives here too: "connecting" and relative times (useAgo) read it.
//
// No persist middleware, on purpose: the member identity is a key, and the
// worklet keeps what must survive a restart. Don't add it.
import { namedStore } from './dev'
import { previewCleared } from './preview'
import { services } from './services'

export type Session = {
  started: boolean
  onboarded: boolean
  commitment: string | null
  creating: boolean
  joinedAt: number
  joinError: string | null
  now: number
}

export const initialSession = (): Session => ({
  started: false,
  onboarded: false,
  commitment: null,
  creating: false,
  joinedAt: 0,
  joinError: null,
  now: 0
})

export const sessionStore = namedStore<Session>('citizen-blog/session', initialSession)

const { setState } = sessionStore

export function clockTicked(now: number) {
  setState({ now }, false, 'clockTicked')
}

// Reopen where the person left off: a saved blog key skips onboarding and
// counts as just joined.
// False if the peer didn't answer; the app then stays on its blank launch view.
export async function startSession() {
  const { peer, now } = services()
  let res: { commitment: string | null; blog: string | null }
  try {
    res = await peer.call('start')
  } catch {
    return false
  }
  const hasBlog = !!res.blog
  const at = now()
  setState((s) => ({ commitment: res.commitment, started: true, onboarded: hasBlog || s.onboarded, joinedAt: hasBlog ? at : s.joinedAt }), false, 'sessionStarted')
  return true
}

// True once the device has a member identity.
export async function createIdentity() {
  setState({ creating: true }, false, 'identityRequested')
  try {
    const { commitment } = await services().peer.call<{ commitment: string }>('createIdentity')
    setState({ commitment, creating: false }, false, 'identityCreated')
    return true
  } catch {
    setState({ creating: false }, false, 'identityFailed')
    return false
  }
}

export function finishOnboarding() {
  setState({ onboarded: true }, false, 'onboardingFinished')
}

// Shows onboarding again without touching the key or the joined blog.
export function resetOnboarding() {
  setState({ onboarded: false, joinError: null }, false, 'onboardingReset')
  previewCleared()
}

// False if the peer refused; the person stays where they are.
export async function leaveBlog() {
  try {
    await services().peer.call('leave')
  } catch {
    return false
  }
  setState({ onboarded: false }, false, 'blogLeft')
  previewCleared()
  return true
}
