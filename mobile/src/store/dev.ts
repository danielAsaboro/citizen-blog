// Every store is a vanilla Zustand store (runs in Node for the tests). In a dev
// build each one shows up in Redux DevTools under its name, with every change
// named after the event that caused it. Release builds and tests skip it.
import { devtools } from 'zustand/middleware'
import { createStore, type StateCreator } from 'zustand/vanilla'

declare const __DEV__: boolean | undefined
export const DEV = typeof __DEV__ !== 'undefined' && !!__DEV__

export function namedStore<T extends object>(name: string, initial: () => T) {
  const init: StateCreator<T, [['zustand/devtools', never]]> = () => initial()
  return createStore<T>()(devtools(init, { name, enabled: DEV }))
}
