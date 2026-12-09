import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { createMulberry32 } from '../../../../modeler-v2/src/api/rng.js';
import { evaluate } from '../../../../modeler-v2/src/evaluator/index.js';
import { buildGeometry } from '../../../../modeler-v2/src/geometry/index.js';
import type { GeometryBuffers } from '../../../../modeler-v2/src/geometry/types.js';
import { createModeler } from '../../../../modeler-v2/src/index.js';
import { lowerProgram, parse } from '../../../../modeler-v2/src/language/index.js';

const names = [
  '01-floating-citadel',
  '02-moonlit-portal',
  '03-crystal-sanctuary',
  '04-fey-mushroom-grove',
  '05-arcane-observatory',
  '06-jade-dragon',
];

const bytes = (a: { buffer: ArrayBufferLike; byteOffset: number; byteLength: number }) =>
  Buffer.from(new Uint8Array(a.buffer, a.byteOffset, a.byteLength));

const root = new URL('../../../', import.meta.url);

for (const name of names)
  it(`[GEO-R070] [GEO-R071] [RND-R172] ${name} is deterministic, composed and reusable`, () => {
    const source = readFileSync(new URL(`public/samples/fantasy/${name}.mdg`, root), 'utf8');
    expect(source.split('\n').length).toBeLessThan(160);
    expect(source).toMatch(/\d+\*\{/);
    const helpers = [...source.matchAll(/rule (\w+)\s*\{/g)].map((m) => m[1]).filter(Boolean);
    expect(
      helpers.filter((n) => (source.match(new RegExp(`\\b${n}\\s*\\{`, 'g')) ?? []).length >= 3)
        .length,
    ).toBeGreaterThanOrEqual(3);
    let geometry: GeometryBuffers | undefined;
    let lights = 0;

    const view = createModeler({
      backend: {
        resize() {},
        upload(g) {
          geometry = g;
        },
        render(f) {
          lights = f.lights?.length ?? 0;
        },
        isAvailable: () => true,
        capturePixels: async () => new Uint8Array(),
        dispose() {},
      },
    });
    try {
      const result = view.compile(source);
      expect(result, JSON.stringify(result)).toMatchObject({ ok: true });
      if (!geometry) throw Error('Missing geometry');
      const first = geometry.positions.slice();
      const saved = [
        geometry.positions,
        geometry.normals,
        geometry.colors,
        geometry.weights,
        geometry.bones,
      ].map(bytes);
      const parsed = parse(source);
      if (!parsed.ok) throw Error('Parse');
      const lowered = lowerProgram(parsed.ast, source);
      if (!lowered.ok) throw Error('Lower');
      const sampled = evaluate(lowered.document.scene, { seed: 1, t: 0, rng: createMulberry32() });
      if (!sampled.ok) throw Error('Evaluate seed1');
      const seeded = buildGeometry(sampled.stream);
      if (!seeded.ok) throw Error('Build seed1');
      expect(bytes(seeded.buffers.positions).equals(bytes(first))).toBe(true);
      expect(first.length / 12).toBeGreaterThanOrEqual(100);
      expect(first.length / 12).toBeLessThanOrEqual(60000);
      for (const a of [geometry.positions, geometry.normals, geometry.colors, geometry.weights])
        expect(a.every(Number.isFinite)).toBe(true);
      for (let axis = 0; axis < 3; axis++) {
        let min = Number.POSITIVE_INFINITY;
        let max = Number.NEGATIVE_INFINITY;
        for (let i = axis; i < first.length; i += 4) {
          min = Math.min(min, first[i] ?? 0);
          max = Math.max(max, first[i] ?? 0);
        }
        expect(max - min).toBeLessThan(30);
      }
      expect(lights).toBeGreaterThan(0);
      expect(parsed.ast.statements).toEqual(
        expect.arrayContaining([
          expect.objectContaining({ kind: 'directive', name: 'camerarule' }),
        ]),
      );
      expect(view.compile(source).ok).toBe(true);
      [
        geometry.positions,
        geometry.normals,
        geometry.colors,
        geometry.weights,
        geometry.bones,
      ].forEach((a, i) => expect(bytes(a).equals(saved[i] ?? Buffer.alloc(0))).toBe(true));
    } finally {
      view.dispose();
    }
    expect(readFileSync(new URL('src/sample-library.ts', root), 'utf8')).toContain(
      `'fantasy/${name}.mdg'`,
    );
    const manifest = JSON.parse(
      readFileSync(new URL(`public/samples/fantasy/${name}.scene.json`, root), 'utf8'),
    );
    expect(manifest.tags).toContain('fantasy');
    expect(manifest.description.length).toBeGreaterThan(30);
  });
