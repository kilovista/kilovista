// SPDX-FileCopyrightText: 2026 Kilovista contributors
// SPDX-License-Identifier: Apache-2.0

import react from '@vitejs/plugin-react';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  plugins: [react()],
  // The minified bundle drops the libraries' notices, so ship them beside it.
  build: {
    license: { fileName: 'licenses.txt' },
    rolldownOptions: {
      output: {
        // Keep stable data and the renderer cacheable across changes to the game.
        codeSplitting: {
          includeDependenciesRecursively: false,
          groups: [
            { name: 'profiles', test: /\/world\/data\/world-(district|preview)\.json$/ },
            { name: 'three', test: /\/node_modules\/three\// },
          ],
        },
      },
    },
  },
  server: {
    proxy: {
      '/api': 'http://127.0.0.1:8080',
    },
  },
  test: {
    environment: 'jsdom',
    setupFiles: ['./src/test/setup.ts'],
    // Multi-step renders can exceed five seconds under load even when each query succeeds.
    testTimeout: 10000,
    coverage: {
      provider: 'v8',
      include: ['src/**/*.{ts,tsx}'],
      exclude: ['src/**/*.d.ts'],
      reporter: ['text', 'json', 'html'],
      thresholds: {
        branches: 80,
        functions: 80,
        lines: 80,
        statements: 80,
      },
    },
  },
});
