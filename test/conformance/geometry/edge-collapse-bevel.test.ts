import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { loadFont } from '../../../../modeler-v2/src/fonts/index.js';
import type { GeometryBuffers } from '../../../../modeler-v2/src/geometry/index.js';
import {
  frontVertices,
  planOffsetFront,
} from '../../../../modeler-v2/src/geometry/offset-front.js';
import { createModeler } from '../../../../modeler-v2/src/index.js';

function assertClosed(g: GeometryBuffers) {
  const edges = new Map<string, number>();
  const balance = new Map<string, number>();
  let volume = 0;
  const p = g.positions;
  for (let i = 0; i < p.length; i += 12) {
    const points = [0, 4, 8].map(
      (j) => [p[i + j] ?? 0, p[i + j + 1] ?? 0, p[i + j + 2] ?? 0] as const,
    );
    const a = points[0];
    const b = points[1];
    const c = points[2];
    if (!a || !b || !c) throw Error('triangle');
    const cross = [
      (b[1] - a[1]) * (c[2] - a[2]) - (b[2] - a[2]) * (c[1] - a[1]),
      (b[2] - a[2]) * (c[0] - a[0]) - (b[0] - a[0]) * (c[2] - a[2]),
      (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]),
    ];
    expect(Math.hypot(...cross)).toBeGreaterThan(1e-14);
    volume +=
      (a[0] * (b[1] * c[2] - b[2] * c[1]) +
        a[1] * (b[2] * c[0] - b[0] * c[2]) +
        a[2] * (b[0] * c[1] - b[1] * c[0])) /
      6;
    const keys = points.map((p) => p.map((v) => v).join(','));
    for (let j = 0; j < 3; j++) {
      const edge = [keys[j], keys[(j + 1) % 3]].sort().join('|');
      edges.set(edge, (edges.get(edge) ?? 0) + 1);
      balance.set(
        edge,
        (balance.get(edge) ?? 0) + ((keys[j] ?? '') < (keys[(j + 1) % 3] ?? '') ? 1 : -1),
      );
    }
  }
  expect([...edges.values()].filter((n) => n !== 2)).toEqual([]);
  expect([...balance.values()].filter((n) => n !== 0)).toEqual([]);
  expect(volume).toBeGreaterThan(0);
}

it('[RND-R113] [GEO-R045] [GEO-R046] compiles the actual font plaque with seven M collapses and repeats seek/recompile', () => {
  const root = new URL('../../../public/', import.meta.url);
  const loaded = loadFont(
    Uint8Array.from(readFileSync(new URL('fonts/open-sans/OpenSans-Bold.ttf', root))).buffer,
  );
  if (!loaded.ok) throw Error('font');
  const s = readFileSync(new URL('samples/text-cutout-circle.mdg', root), 'utf8');
  expect(s).toContain('width .02 depth .02 segments 4 edgecollapse true');
  expect(s).not.toMatch(/permissive true|miterlimit 1\.1/);
  const m = loaded.font.outline('MODEL', 0.002)[0]?.map(([x, y]) => [x * 0.8, y * 0.8] as const);
  if (!m) throw Error('M');
  const before = JSON.stringify(m);
  const plan = planOffsetFront(m, 0.02);
  expect(plan.events).toHaveLength(7);
  expect(plan.stages[plan.stages.length - 1]?.edges.map((e) => e.id)).toEqual(
    Array.from({ length: 22 }, (_, i) => i).filter((i) => ![11, 2, 20, 3, 19, 4, 18].includes(i)),
  );
  expect(frontVertices(plan.stages[plan.stages.length - 1]?.edges ?? [], 0.02)).toHaveLength(15);
  expect(JSON.stringify(m)).toBe(before);
  let result: GeometryBuffers | undefined;
  const view = createModeler({
    fonts: { 'local-font': loaded.font },
    backend: {
      resize() {},
      upload(g) {
        result = g;
      },
      render() {},
      isAvailable: () => true,
      capturePixels: async () => new Uint8Array(),
      dispose() {},
    },
  });
  try {
    expect(view.compile(s)).toMatchObject({ ok: true });
    if (!result) throw Error('upload');
    for (const a of [result.positions, result.normals, result.colors, result.weights])
      expect(a.every(Number.isFinite)).toBe(true);
    assertClosed(result);
    // The D/O counters remain material islands; the M stem remains an opening.
    const outlines = loaded.font.outline('MODEL', 0.002);
    const contains = (x: number, y: number) =>
      capContains(result?.positions ?? new Float32Array(), 0.14, x, y);
    for (const i of [1, 3]) {
      const ring = outlines[i];
      if (!ring) throw Error('glyph');
      expect(contains(Math.min(...ring.map((p) => p[0])) * 0.8 - 1.49 + 0.025, 0)).toBe(false);
    }
    let counters = 0;
    for (const ring of outlines) {
      let area = 0;
      let x = 0;
      let y = 0;
      for (let i = 0; i < ring.length; i++) {
        const a = ring[i];
        const b = ring[(i + 1) % ring.length];
        if (!a || !b) throw Error('glyph');
        const cross = a[0] * b[1] - b[0] * a[1];
        area += cross;
        x += (a[0] + b[0]) * cross;
        y += (a[1] + b[1]) * cross;
      }
      if (area > 0) {
        expect(contains((x / (3 * area)) * 0.8 - 1.49, (y / (3 * area)) * 0.8 - 0.29)).toBe(true);
        counters++;
      }
    }
    expect(counters).toBe(2);
    const first = result.positions.slice();
    view.seek(1);
    view.seek(0);
    expect(result.positions).toEqual(first);
    expect(view.compile(s).ok).toBe(true);
    expect(result.positions).toEqual(first);
  } finally {
    view.dispose();
  }
}, 30000);

function capContains(p: Float32Array, z: number, x: number, y: number): boolean {
  for (let i = 0; i < p.length; i += 12) {
    if (![2, 6, 10].every((j) => Math.abs((p[i + j] ?? 0) - z) < 1e-6)) continue;
    const signs = [0, 4, 8].map((j, k) => {
      const n = ((k + 1) % 3) * 4;
      return (
        ((p[i + n] ?? 0) - (p[i + j] ?? 0)) * (y - (p[i + j + 1] ?? 0)) -
        ((p[i + n + 1] ?? 0) - (p[i + j + 1] ?? 0)) * (x - (p[i + j] ?? 0))
      );
    });
    if (signs.every((s) => s >= -1e-9) || signs.every((s) => s <= 1e-9)) return true;
  }
  return false;
}
