import { defineConfig, mergeConfig } from 'vitest/config';
import viteConfig from './vite.config.js';

export default mergeConfig(
  viteConfig,
  defineConfig({
    resolve: { dedupe: ['vitest'] },
    test: {
      include: ['test/conformance/**/*.test.ts'],
      environment: 'node',
      passWithNoTests: false,
    },
  }),
);
