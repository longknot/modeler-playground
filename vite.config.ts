import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';

export default defineConfig({
  base: process.env.GITHUB_PAGES === 'true' ? '/modeler-playground/' : '/',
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
