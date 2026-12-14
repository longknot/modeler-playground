import { readFileSync, readdirSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { expect, it } from 'vitest';
import { SAMPLES } from '../../fixtures/sample-library.js';
import { compileSample } from '../../sample-compilation.js';

const root = new URL('../../../', import.meta.url);
const read = (path: string) => readFileSync(new URL(path, root), 'utf8');

it('[GOV-R010] keeps feature inputs independent of the live gallery', () => {
  function inspect(directory: string) {
    for (const entry of readdirSync(new URL(directory, root), { withFileTypes: true })) {
      const path = `${directory}${entry.name}`;
      if (entry.isDirectory()) inspect(`${path}/`);
      else if (entry.name.endsWith('.test.ts') && !path.includes('/governance/') &&
        !path.endsWith('/scene/gallery.test.ts') && !path.endsWith('/scene/sample-compilation.test.ts')) {
        expect(read(path), path).not.toMatch(/["'`](?:\.\.\/)*public\/samples/);
      }
    }
  }
  inspect('test/conformance/');
  for (const file of ['test/browser.test.mjs', 'test/tracer-adapter.test.mjs'])
    expect(read(file), file).not.toContain('../public/samples');
  expect(read('scripts/webgpu-environment-demos.mjs')).not.toContain('../public/samples');
  expect(read('test/fixtures/sample-library.ts')).not.toContain('../../src/sample-library');
});

it('[GOV-R010] separates the fixture browser build from production and never refreshes fixtures during checks', () => {
  const config = read('vite.browser-tests.config.ts');
  expect(config).toContain('test/fixtures/public');
  expect(config).toContain('test/fixtures/sample-library.ts');
  expect(config).toContain('test-dist');
  expect(read('vite.config.ts')).not.toContain('test/fixtures');
  const runner = read('scripts/test-browser.mjs');
  expect(runner).toContain('vite.browser-tests.config.ts');
  expect(runner).toContain('mkdtemp(');
  expect(runner).toContain('finally');
  expect(read('test/browser.test.mjs')).toContain('MODELER_BROWSER_TEST_DIST');
  expect(runner).not.toMatch(/copyFile|cpSync|writeFile/);
  const scripts = JSON.parse(read('package.json')).scripts;
  expect(scripts.test).toContain('test:browser');
  expect(scripts['test:browser']).toContain('scripts/test-browser.mjs');
});

it('[GOV-R010] keeps the frozen catalog and feature resources independently compilable', async () => {
  const folder = new URL('test/fixtures/public/samples/', root);
  const catalog = JSON.parse(await readFile(new URL('gallery.json', folder), 'utf8'));
  expect(catalog.entries.map((entry: { sample: string }) => entry.sample)).toEqual(SAMPLES);
  const load = async (url: string) => {
    const resolved = new URL(url);
    // Shared shipped fonts belong to the UI; model resources stay fixture-owned.
    if (resolved.href.startsWith(new URL('test/fixtures/public/fonts/', root).href))
      return new Uint8Array(await readFile(new URL(`public/fonts/${resolved.pathname.split('/fonts/')[1]}`, root)));
    return new Uint8Array(await readFile(resolved));
  };
  for (const entry of catalog.entries as { sample: string; manifest: string }[])
    await compileSample(entry.sample, new URL(entry.manifest, folder), load);
  const animation = new URL('animation.mdg', folder);
  const manifest = new TextEncoder().encode(JSON.stringify({ version: 1, source: animation.href }));
  await compileSample('file-upload-animation', new URL('upload.scene.json', folder),
    async (url) => url.endsWith('/upload.scene.json') ? manifest : load(url));
}, 30000);
