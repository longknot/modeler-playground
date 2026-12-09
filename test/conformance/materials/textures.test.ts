import { expect, it } from 'vitest';
import {
  TRI,
  geometry,
  source,
} from '../../../../modeler-v2/test/conformance/materials/helpers.js';

it('[RND-R166] discovers conservative parsed dependencies and keeps invalid source editable', async () => {
  const { materialTextureNames } = await import('../../../src/texture-assets.js');
  expect(
    materialTextureNames(
      source(
        'MATERIAL {texture "Z"} MATERIAL {texture ""}',
        'rule UNUSED { MATERIAL {texture "A"} MATERIAL {texture "Z"} }',
      ),
    ),
  ).toEqual(['A', 'Z']);
  expect(materialTextureNames(`// texture "Ignored"\n${source(TRI)}`)).toEqual([]);
  expect(materialTextureNames('invalid source')).toBeNull();
});

it('[RND-R164] ships textured multi-material quads and an explicit-UV swept ribbon', async () => {
  const { readFile } = await import('node:fs/promises');
  const root = new URL('../../../public/samples/textures/', import.meta.url);
  for (const name of ['material-quads', 'uv-ribbon']) {
    const text = await readFile(new URL(`${name}.mdg`, root), 'utf8');
    const g = geometry(text);
    expect(g.positions.length).toBeGreaterThan(0);
    expect(g.materials?.every((m) => Boolean(m.texture))).toBe(true);
    const us = Array.from(g.weights).filter((_, i) => i % 4 === 0);
    const vs = Array.from(g.weights).filter((_, i) => i % 4 === 1);
    expect(Math.max(...us) - Math.min(...us)).toBeGreaterThan(0.9);
    expect(Math.max(...vs) - Math.min(...vs)).toBeGreaterThan(0.9);
    if (name === 'material-quads') expect(new Set(g.materialIds).size).toBe(2);
  }
});

it.skipIf(process.env.MODELER_MATERIAL_TEXTURE_BROWSER !== '1')(
  '[RND-R164] [RND-R165] [RND-R166] [RND-R167] verifies native texture pixels, capture and portable Assets workflows',
  async () => {
    const { execFile } = await import('node:child_process');
    const { promisify } = await import('node:util');
    const { fileURLToPath } = await import('node:url');
    const result = await promisify(execFile)(
      process.execPath,
      [
        '--test',
        '--test-name-pattern=material textures render|explicit UV orientation|image assets reject alpha',
        'test/browser.test.mjs',
      ],
      {
        cwd: fileURLToPath(new URL('../../../', import.meta.url)),
        timeout: 540000,
        env: { ...process.env, REQUIRE_WEBGPU: '1' },
      },
    );
    expect(result.stdout).toContain('# pass 3');
    expect(result.stdout).toContain('# fail 0');
    expect(result.stdout).toContain('fallback=false');
  },
  550000,
);
