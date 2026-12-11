// Store tests run in Node: no React Native, the worklet faked through services.
import { defineConfig } from 'vitest/config'

export default defineConfig({
  test: { include: ['test/**/*.test.ts'], environment: 'node' }
})
