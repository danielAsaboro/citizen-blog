// Joining a blog by its key, and looking for peers again. Both stamp the time
// on the session, so an empty peer list reads as "connecting" for a while.
import { isBlogKey, NOT_A_KEY, reason } from './convert'
import { liveNetworkRequested } from './preview'
import { services } from './services'
import { sessionStore } from './session'

const { setState } = sessionStore

// True if the peer joined. A refusal is kept as a sentence for the screen.
export async function joinBlog(key: string) {
  const { peer, now } = services()
  if (!isBlogKey(key)) {
    setState({ joinError: NOT_A_KEY }, false, 'joinRefused')
    return false
  }
  setState({ joinError: null, joinedAt: now() }, false, 'joinRequested')
  try {
    await peer.call('join', { key })
    return true
  } catch (err) {
    setState({ joinError: reason(err) }, false, 'joinFailed')
    return false
  }
}

export function joinErrorDismissed() {
  setState({ joinError: null }, false, 'joinErrorDismissed')
}

// Drops forced network and feed states and looks for peers again. A failed
// refresh is not an error: the network banner already says what's wrong.
export async function refreshFeed() {
  const { peer, now } = services()
  setState({ joinedAt: now() }, false, 'refreshRequested')
  liveNetworkRequested()
  await peer.call('refresh').catch(() => {})
}
