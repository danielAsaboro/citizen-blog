// Launches the real app (every route in app/, the real root layout, peer bridge
// and stores) at a URL, the way expo-router's own testing library does. Only
// the worklet is fake (fakes/bare-kit.ts), plus the native edges in setup.ts.

import { jest } from '@jest/globals'
import { act, screen, userEvent, within } from '@testing-library/react-native'
import { router, type Href } from 'expo-router'
import { renderRouter } from 'expo-router/testing-library'
import { resetStores } from '../../src/store/testing'
import { worklet } from './fakes/bare-kit'
import { NOW } from './fixtures'

export async function launch(url = '/') {
  // The stores are module singletons: a launch is a fresh process
  resetStores()
  const app = renderRouter('./app', { initialUrl: url })
  // renderRouter has just turned on Jest's fake timers; the app's clock
  // (Date.now in the peer bridge) starts at a fixed hour
  jest.setSystemTime(NOW)
  await app
  // Fonts load, the worklet says ready, `start` is answered, state arrives
  await advance()
  // Not the render result itself: it is a thenable, and an async function would unwrap it
  return { pathname: () => app.getPathname() }
}

// A tap on a tab or the header's toolbar: both are native, so they have no
// elements to press here
export const go = (path: Href) => act(() => router.navigate(path))

// The back gesture, or a swipe down on a sheet
export const back = () => act(() => router.back())

// NativeTabs keeps every tab mounted, as iOS does; a user sees only the one in
// front, so queries look there (or at the whole screen outside the tabs)
export function shown() {
  const [tab] = screen.container.queryAll(
    (n) => n.type === 'RNSBottomTabsScreen' && n.props.isFocused === true
  )
  return tab ? within(tab) : screen
}

// Move the fake clock (the proving bar, the 5-second store clock), letting
// worklet replies land on the way
export const advance = (ms = 0) => act(() => jest.advanceTimersByTimeAsync(ms))

// A user whose waits run on the same fake clock
export const user = () => userEvent.setup({ advanceTimers: jest.advanceTimersByTime })

export { worklet }
