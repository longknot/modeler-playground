import { readFile } from 'node:fs/promises';
import { expect, it } from 'vitest';
import { SAMPLES } from '../../../src/sample-library.js';
import { compileSample } from '../../sample-compilation.js';

for (const sample of SAMPLES)
  it(`[RND-R176] loads resources and compiles the current gallery entry ${sample}`, async () => {
  const root = new URL('../../../public/samples/', import.meta.url);
  const catalog = JSON.parse(await readFile(new URL('gallery.json', root), 'utf8'));
  const entry = catalog.entries.find((entry: { sample: string }) => entry.sample === sample);
  expect(entry, sample).toBeDefined();
  await compileSample(sample, new URL(entry.manifest, new URL('gallery.json', root)),
    async (url) => new Uint8Array(await readFile(new URL(url))));
}, 30000);

const baseURL = new URL('file:///synthetic/arbitrary.scene.json');
const valid = 'startshape S\nrule S { BALL {} }';
const files = (source = valid, resources = {}) => async (url: string) => {
  if (url === baseURL.href) return new TextEncoder().encode(JSON.stringify({
    version: 1, source: './arbitrary.mdg', resources,
  }));
  if (url === new URL('./arbitrary.mdg', baseURL).href) return new TextEncoder().encode(source);
  throw Error(`Missing resource: ${url}`);
};

it('[RND-R176] accepts arbitrary names and rejects invalid sources with sample diagnostics', async () => {
  await expect(compileSample('new-artwork.mdg', baseURL, files())).resolves.toBeUndefined();
  await expect(compileSample('broken.mdg', baseURL, files('@invalid'))).rejects.toThrow(/broken.mdg.*LANG-E006/s);
  await expect(compileSample('empty.mdg', baseURL, files('startshape S\nrule S {}'))).rejects.toThrow(/empty.mdg.*empty/s);
});

it('[RND-R176] reports missing image resources and malformed manifests instead of silently compiling', async () => {
  await expect(compileSample('missing-image.mdg', baseURL, files(valid, {
    Picture: { kind: 'image', uri: './missing.png' },
  }))).rejects.toThrow(/missing-image.mdg.*Picture.*Missing resource/s);
  await expect(compileSample('bad-manifest.mdg', baseURL, async () => new TextEncoder().encode('{')))
    .rejects.toThrow(/bad-manifest.mdg.*API-E006/s);
});
