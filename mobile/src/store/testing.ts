// The raw stores, for tests and for code outside React only. Screens use the
// hooks and actions from ./index.
import { feedStore, initialFeed } from './feed'
import { previewStore } from './preview'
import { initialProving, provingStore } from './proving'
import { initialSession, sessionStore } from './session'

export { feedStore, previewStore, provingStore, sessionStore }

export function resetStores() {
  sessionStore.setState(initialSession(), true)
  feedStore.setState(initialFeed(), true)
  provingStore.setState(initialProving(), true)
  previewStore.setState({}, true)
}
