import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { createModeler } from '../../../../modeler-v2/src/index.js';

it('[RND-R094] knots defaults and all presets compile with finite geometry and repeat seek', () => {
  const source = readFileSync(
    new URL('../../../public/samples/legacy/knots.mdg', import.meta.url),
    'utf8',
  );
  let positions = new Float32Array();
  let normals = new Float32Array();
  const view = createModeler({
    backend: {
      resize() {},
      upload(g) {
        positions = g.positions.slice();
        normals = g.normals.slice();
      },
      render() {},
      isAvailable() {
        return true;
      },
      capturePixels: async () => new Uint8Array(),
      dispose() {},
    },
  });
  expect(view.compile(source).ok).toBe(true);
  expect(view.getParams().map((p) => p.name)).toEqual([
    'X',
    'Y',
    'Z',
    'radius',
    'step_size',
    'steps',
    'color',
  ]);
  const initial = positions.slice();
  expect(initial.length / 12).toBe(40010);
  expect(positions.every(Number.isFinite)).toBe(true);
  expect(normals.every(Number.isFinite)).toBe(true);
  view.seek(1);
  view.seek(0);
  expect(positions).toEqual(initial);
  const presets = view.getPresets();
  expect(Object.keys(presets)).toHaveLength(10);
  expect(Object.entries(presets).map(([name, p]) => [name, p.X, p.Y, p.Z, p.steps])).toEqual([
    ['p_5_16_18', 5, 16, 18, 2000],
    ['p_5_85_1', 5, 85, 1, 2000],
    ['p_63_33_20', 63, 33, 20, 4000],
    ['p_56_9_75', 56, 9, 75, 4000],
    ['p_71_24_39', 71, 24, 39, 4000],
    ['p_93_15_67', 93, 15, 67, 4000],
    ['p_16_80_73', 16, 80, 73, 4000],
    ['p_64_16_73', 64, 16, 73, 4000],
    ['p_64_32_91', 64, 32, 91, 4000],
    ['p_59_15_84', 59, 15, 84, 4000],
  ]);
  const signatures = new Set<string>();
  for (const params of Object.values(presets)) {
    view.setParams(params);
    expect(view.compile(source).ok).toBe(true);
    expect(positions.length / 12).toBe((Number(params.steps) + 1) * 10);
    expect(positions.every(Number.isFinite)).toBe(true);
    expect(normals.every(Number.isFinite)).toBe(true);
    signatures.add(createHash('sha256').update(new Uint8Array(positions.buffer)).digest('hex'));
  }
  expect(signatures.size).toBe(10);
  view.dispose();
}, 30000);
