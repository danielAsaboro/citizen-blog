// Native edges the screens touch, for every screen test. The worklet itself
// (react-native-bare-kit), its bundles, the native prover and the WebView are
// swapped in package.json's moduleNameMapper, so src/data/peer.tsx never loads
// native code.

import { jest } from '@jest/globals'

// SafeAreaProvider renders nothing until the native side reports insets,
// which never happens under Jest; the library ships this mock for that
jest.mock(
  'react-native-safe-area-context',
  () => require('react-native-safe-area-context/jest/mock').default
)

// peer.tsx starts the worklet in the app's documents folder
jest.mock('expo-file-system', () => ({
  Paths: { document: { uri: 'file:///document' } },
  File: class {}
}))
