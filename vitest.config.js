// vitest.config.js
import { defineConfig } from 'vitest/config';
import path from 'path';
import { readFileSync } from 'fs';

const pkg = JSON.parse(readFileSync(path.resolve(import.meta.dirname, 'package.json'), 'utf-8'));

export default defineConfig({
  define: {
    __LIB_VERSION__: JSON.stringify(pkg.version),
  },
  test: {
    globals: true,
    environment: 'node',
    // Sanctioned run-category tags (testing-guide 7). Vitest 4.1 requires a tag
    // to be declared here before a test may apply it.
    tags: [
      { name: '@property', description: 'Property-based (fast-check) tests.' },
    ],
    // Keep vitest's default module isolation (`isolate: true`) on: several
    // parser/element test files mutate the shared blissElementDefinitions
    // singleton. Most pair their setup with afterAll cleanup, but do not switch
    // to `isolate: false` for speed without first auditing tests/ for definition
    // leaks; an un-cleaned file would then bleed definitions into later files.
    exclude: [
      '**/node_modules/**',
      '**/dist/**',
      // Stryker sandboxes hold full copies of tests/; never discover those.
      '**/.stryker-tmp/**',
      '**/.worktrees/**',
      // Tests that drive real browsers have a config of their own
      // (`vitest.browser.config.js`, `pnpm run test:browser`).
      'tests/browser/**',
    ],
    root: '.',
    reporters: ['verbose'],
    projects: [
      {
        extends: true,
        test: {
          include: ['tests/**/*.{test,spec}.js'],
          exclude: [
            'tests/browser/**',
            'tests/**/*.e2e.{test,spec}.js',
            'tests/**/*.dist.{test,spec}.js',
            // Property-based tests (fast-check) run randomized/seeded iterations;
            // they are a distinct runtime profile kept out of the fast default
            // loop and run as their own gate (`pnpm test:property`).
            'tests/**/*.property.{test,spec}.js',
            // Release gates: each fails until a named decision is recorded in
            // it, so they stop a release and never the everyday loop.
            'tests/**/*.gate.{test,spec}.js',
          ],
          name: 'lib',
          // The lib project includes canvas-backed meta-tests
          // (tests/visual-comparison.test.js) whose first render JIT-loads the
          // node-canvas native module and can exceed vitest's 5s default on a
          // cold start. Match the e2e project's allowance so a cold run is not
          // spuriously red.
          testTimeout: 30000,
          hookTimeout: 30000,
        }
      },
      {
        extends: true,
        test: {
          include: ['tests/**/*.e2e.{test,spec}.js'],
          name: 'e2e',
          testTimeout: 30000,
          hookTimeout: 30000,
        }
      },
      {
        extends: true,
        test: {
          include: ['tests/**/*.dist.{test,spec}.js'],
          name: 'dist',
        }
      },
      {
        extends: true,
        test: {
          include: ['tests/**/*.property.{test,spec}.js'],
          name: 'property',
          // fast-check runs many iterations per property; give the same
          // allowance as e2e so a cold run is not spuriously red.
          testTimeout: 30000,
          hookTimeout: 30000,
        }
      },
      {
        extends: true,
        test: {
          // Run by `test:all` only, which is what a release runs: a gate
          // that is not decided yet keeps the release from being cut.
          include: ['tests/**/*.gate.{test,spec}.js'],
          name: 'gates',
        }
      },
    ],
  },
  resolve: {
    alias: {
      '@': path.resolve(__dirname, './src'),
    },
  },
});