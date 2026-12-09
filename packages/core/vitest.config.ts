import { defineConfig } from 'vitest/config'

export default defineConfig({
  test: {
    // Property tests run hundreds of random histories; under a full parallel run some take
    // several seconds, which would trip the 5 s default without any real failure.
    testTimeout: 30_000,
  },
})
