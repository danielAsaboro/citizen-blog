// Store tests run in Node: no React Native, the worklet faked through services.
// The screens (test/screens) run under jest-expo instead.
import { defineConfig } from 'vitest/config'

export default defineConfig({
  test: {
    include: ['test/**/*.test.ts'],
    exclude: ['test/screens/**', '**/node_modules/**'],
    environment: 'node'
  }
})
