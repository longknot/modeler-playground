import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { promisify } from 'node:util';
import { expect, it } from 'vitest';
import { createModeler } from '../../../../modeler-v2/src/index.js';
import {
  decodeRadianceHDR,
  loadScene,
  loadSceneEnvironment,
  parseSceneManifest,
} from '../../../../modeler-v2/src/scene/index.js';
import { fakeBackend } from '../../../../modeler-v2/test/conformance/api/helpers.js';

const root = new URL('../../../', import.meta.url);

const folder = new URL('test/fixtures/public/samples/environments/', root);

const names = ['01-studio-metals', '02-daylight-diffuse', '03-glass-gallery'];

for (const name of names) {
  it(`[RND-R129] [RND-R130] ${name} prepares a relative HDR manifest and finite deterministic material scene`, async () => {
    const url = new URL(`${name}.scene.json`, folder);
    const parsed = parseSceneManifest(await readFile(url, 'utf8'));
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) throw Error('Invalid manifest');
    expect(parsed.value.source).toBe(`./${name}.mdg`);
    expect(parsed.value.render?.environment?.resource).toBe(
      name === '02-daylight-diffuse' ? 'Daylight' : 'Studio',
    );
    const options = {
      baseURL: url.href,
      load: async (uri: string) => new Uint8Array(await readFile(new URL(uri))),
    };
    const [prepared, environment] = await Promise.all([
      loadScene(parsed.value, options),
      loadSceneEnvironment(parsed.value, options),
    ]);
    expect(prepared.ok).toBe(true);
    expect(environment.ok).toBe(true);
    if (!prepared.ok || !environment.ok || !environment.value) throw Error('Demo did not prepare');
    const source = prepared.value.source;
    expect(source).toMatch(/camerarule CAMERA/);
    expect(source).toMatch(/cameratarget TARGET/);
    expect(source).not.toMatch(/\blightrule\b|\bLIGHT\s*\{/i);
    expect(environment.value.width).toBe(128);
    expect(environment.value.height).toBe(64);
    const fake = fakeBackend();
    const model = createModeler({
      backend: {
        ...fake,
        getCapabilities: () => ({
          contractVersion: 1,
          technology: 'custom',
          mode: 'path-traced',
          supportedFeatures: [],
          enabledFeatures: [],
          supportedMaterialModels: ['surface-v1'],
        }),
      },
    });
    try {
      expect(model.compile(source)).toEqual({ ok: true, diagnostics: [] });
      const geometry = fake.state.uploads.at(-1);
      if (!geometry) throw Error('No geometry');
      expect(geometry.positions.length / 12).toBeLessThan(10000);
      expect(geometry.primitives?.length).toBeGreaterThanOrEqual(3);
      for (const array of [geometry.positions, geometry.normals, geometry.colors])
        expect(array.every(Number.isFinite)).toBe(true);
      expect(fake.state.renders.at(-1)?.lights ?? []).toHaveLength(0);
      const materials = geometry.materials ?? [];
      expect(materials.length).toBeGreaterThanOrEqual(3);
      expect(materials.every((material) => material.emission.every((v) => v === 0))).toBe(true);
      if (name === '01-studio-metals') {
        expect(
          materials.some((material) => material.metallicity === 1 && material.glossiness === 1),
        ).toBe(true);
        expect(
          materials.some((material) => material.metallicity === 1 && material.glossiness < 0.8),
        ).toBe(true);
      } else if (name === '02-daylight-diffuse') {
        expect(
          materials.every(
            (material) =>
              material.transmission === 0 &&
              material.reflectivity === 0 &&
              material.metallicity === 0,
          ),
        ).toBe(true);
        expect(
          new Set(materials.map((material) => material.baseColor.join(','))).size,
        ).toBeGreaterThanOrEqual(3);
      } else {
        expect(
          materials.filter((material) => material.transmission === 1 && material.ior > 1).length,
        ).toBeGreaterThanOrEqual(2);
        expect(materials.some((material) => material.transmission === 0)).toBe(true);
      }
      expect(model.compile(source)).toEqual({ ok: true, diagnostics: [] });
      expect(fake.state.uploads.at(-1)?.positions).toEqual(geometry.positions);
      expect(fake.state.uploads.at(-1)?.primitives).toEqual(geometry.primitives);
    } finally {
      model.dispose();
    }
    const catalog = await readFile(new URL('test/fixtures/sample-library.ts', root), 'utf8');
    expect(catalog).toContain(`${name}.scene.json`);
  });
}

it('[RND-R129] bundled HDR maps contain distinct directional chromatic high-dynamic-range radiance', async () => {
  const hashes = new Set<string>();
  for (const file of ['studio.hdr', 'daylight.hdr']) {
    const bytes = await readFile(new URL(file, folder));
    hashes.add(createHash('sha256').update(bytes).digest('hex'));
    const decoded = decodeRadianceHDR(bytes);
    expect(decoded.ok).toBe(true);
    if (!decoded.ok) throw Error('Invalid HDR');
    const pixels = Array.from(decoded.value.pixels);
    expect(Math.max(...pixels)).toBeGreaterThan(1);
    expect(Math.min(...pixels)).toBeGreaterThanOrEqual(0);
    expect(new Set(pixels.map((v) => v.toFixed(3))).size).toBeGreaterThan(100);
    expect(pixels.some((v, i) => i % 3 === 0 && Math.abs(v - (pixels[i + 2] ?? v)) > 0.1)).toBe(
      true,
    );
  }
  expect(hashes.size).toBe(2);
});

it.skipIf(process.env.MODELER_ENVIRONMENT_DEMOS_BROWSER !== '1')(
  '[RND-R129] [RND-R130] [RND-R131] environment demos load atomically and expose real mapped lighting controls in the webapp',
  async () => {
    const result = await promisify(execFile)(
      process.execPath,
      ['scripts/test-browser.mjs', '--test-name-pattern=environment demos'],
      { cwd: root, timeout: 240000 },
    );
    expect(result.stdout).toContain('# fail 0');
  },
  250000,
);
