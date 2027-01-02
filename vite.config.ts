// Build and test configuration for the BuildScope estimator.
import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    globals: true,
    include: ['src/**/*.test.{ts,tsx}'],
    // Starting one worker per test file (about 27) sometimes makes a worker die on Windows. A few at a time is reliable.
    maxWorkers: 6,
    setupFiles: ['src/test-setup.ts'],
    testTimeout: 15000,
  },
});
