import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { createModeler } from '../../../../modeler-v2/src/index.js';

const root = new URL('../../../', import.meta.url);

const meridian = [
  [0, 0],
  [0.38, 0],
  [0.46, 0.12],
  [0.68, 0.32],
  [0.84, 0.62],
  [0.86, 0.9],
  [0.76, 1.18],
  [0.52, 1.48],
  [0.34, 1.72],
  [0.34, 1.92],
  [0.44, 2.1],
  [0.36, 2.1],
  [0.27, 1.94],
  [0.27, 1.72],
  [0.45, 1.51],
  [0.69, 1.2],
  [0.78, 0.92],
  [0.76, 0.65],
  [0.6, 0.38],
  [0.36, 0.16],
  [0, 0.16],
];

it('[GEO-R033] [RND-R106] revolves the hollow meridian with closed seam on a separate supporting disc', () => {
  const source = readFileSync(new URL('public/samples/experimental/lathe-vase.mdg', root), 'utf8');
  expect(readFileSync(new URL('src/sample-library.ts', root), 'utf8')).toContain(
    "'experimental/lathe-vase.mdg'",
  );
  expect(readFileSync(new URL('public/samples/experimental/README.md', root), 'utf8')).toContain(
    'lathe-vase.mdg',
  );
  let positions = new Float32Array();
  const view = createModeler({
    backend: {
      resize() {},
      upload(g) {
        positions = g.positions.slice();
        expect(g.normals.every(Number.isFinite)).toBe(true);
      },
      render() {},
      isAvailable: () => true,
      capturePixels: async () => new Uint8Array(),
      dispose() {},
    },
  });
  try {
    expect(view.compile(source)).toMatchObject({ ok: true });
    const initial = positions.slice();
    expect(initial.length).toBeGreaterThan(0);
    expect(initial.every(Number.isFinite)).toBe(true);
    view.seek(1);
    view.seek(0);
    expect(positions).toEqual(initial);
    expect(view.compile(source)).toMatchObject({ ok: true });
    expect(positions).toEqual(initial);
    expect(view.compile(source.replace('startshape SCENE', 'startshape VASE'))).toMatchObject({
      ok: true,
    });
    expect(positions.length / 12).toBe(96 * meridian.length * 2);
    const actual = new Set<string>();
    const key = (x: number, y: number, z: number) =>
      [x, y, z].map((v) => Math.round(v * 100000)).join(',');
    for (let i = 0; i < positions.length; i += 4)
      actual.add(
        key(positions[i] as number, positions[i + 1] as number, positions[i + 2] as number),
      );
    for (let station = 0; station <= 96; station++)
      for (const [r, h] of meridian) {
        const angle = (station * Math.PI * 2) / 96;
        expect(
          actual.has(
            key((r as number) * Math.cos(angle), h as number, (r as number) * Math.sin(angle)),
          ),
          `station ${station}, ${r},${h}`,
        ).toBe(true);
      }
    expect(view.compile(source.replace('startshape SCENE', 'startshape DISC'))).toMatchObject({
      ok: true,
    });
    const ys = [];
    let radius = 0;
    for (let i = 0; i < positions.length; i += 4) {
      ys.push(positions[i + 1] as number);
      radius = Math.max(radius, Math.hypot(positions[i] as number, positions[i + 2] as number));
    }
    expect(Math.min(...ys)).toBeCloseTo(-0.12, 6);
    expect(Math.max(...ys)).toBeCloseTo(0, 6);
    expect(radius).toBeCloseTo(1.2, 6);
  } finally {
    view.dispose();
  }
});
