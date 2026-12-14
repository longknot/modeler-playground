import { cpSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { defineConfig, mergeConfig } from 'vite';
import production from './vite.config.js';

const local = (path: string) => fileURLToPath(new URL(path, import.meta.url));
let output = local('./test-dist');

// Production code, with test-owned sample inputs. Never writes the deployed dist/.
export default mergeConfig(production, defineConfig({
  publicDir: local('./test/fixtures/public'),
  resolve: {
    alias: [{ find: /^\.\/sample-library(?:\.js)?$/, replacement: local('./test/fixtures/sample-library.ts') }],
  },
  build: { outDir: 'test-dist', emptyOutDir: true },
  plugins: [{
    name: 'shared-ui-assets',
    configResolved(config) { output = config.build.outDir; },
    closeBundle() {
      // Fonts and icons are application resources, not gallery content.
      for (const directory of ['fonts', 'icons'])
        cpSync(local(`./public/${directory}`), `${output}/${directory}`, { recursive: true });
    },
  }],
}));
