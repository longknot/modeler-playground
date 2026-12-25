import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';

import { experiences } from './showcase/entries';

const entry = (path: string) => fileURLToPath(new URL(path, import.meta.url));

export default defineConfig({
  build: {
    rollupOptions: {
      input: {
        playground: entry('./index.html'),
        showcase: entry('./showcase/index.html'),
        ...Object.fromEntries(experiences.map(({slug}) => [
          'experience-' + slug, entry('./showcase/' + slug + '/index.html'),
        ])),
      },
    },
  },
  base: './',
  resolve: {
    alias: {
      '@modeler/scene': fileURLToPath(new URL('../modeler-v2/src/scene/index.ts', import.meta.url)),
      '@modeler/fonts': fileURLToPath(new URL('../modeler-v2/src/fonts/index.ts', import.meta.url)),
      '@modeler/language': fileURLToPath(
        new URL('../modeler-v2/src/language/index.ts', import.meta.url),
      ),
      '@modeler/render': fileURLToPath(
        new URL('../modeler-v2/src/render/index.ts', import.meta.url),
      ),
      '@modeler': fileURLToPath(new URL('../modeler-v2/src/index.ts', import.meta.url)),
    },
  },
  server: {
    port: 5174,
  },
});
