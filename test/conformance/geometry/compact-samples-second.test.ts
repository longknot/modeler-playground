import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { createModeler } from '../../../../modeler-v2/src/index.js';
import type { Command, Frame, LineProfile } from '../../../../modeler-v2/src/ir/index.js';
import { rotateVector } from '../../../../modeler-v2/src/math/quaternions.js';
import {
  stream,
  geometry,
} from '../../../../modeler-v2/test/conformance/geometry/linerule-helpers.js';

const files = [
  'chemistry/06-diamond-cubic.mdg',
  'chemistry/09-silicon-carbide.mdg',
  'sacred-geometry/04-metatrons-cube.mdg',
  'sci-fi/10-holographic-star-map.mdg',
  'sacred-geometry/10-yantra-inspired-relief.mdg',
];

const root = new URL('../../../', import.meta.url);

const close = (a: readonly number[], b: readonly number[]) =>
  a.length === b.length &&
  a.every((v, i) => Math.abs(v - (b[i] ?? Number.POSITIVE_INFINITY)) <= 1e-6);

const attrs = (a: Frame, b: Frame) =>
  close(a.position, b.position) &&
  close([a.scale], [b.scale]) &&
  close(a.color, b.color) &&
  close(a.weight, b.weight);

function orientation(a: Frame, b: Frame) {
  return (
    close(rotateVector(a.orientation, [0, 0, 1]), rotateVector(b.orientation, [0, 0, 1])) &&
    close(rotateVector(a.orientation, [1, 0, 0]), rotateVector(b.orientation, [1, 0, 0]))
  );
}

function posed(frame: Frame, vector: readonly [number, number, number], normal = false) {
  const rotated = rotateVector(frame.orientation, vector);
  return normal ? rotated : rotated.map((v, i) => (frame.position[i] ?? 0) + v * frame.scale);
}

function section(a: Frame, b: Frame, profile: LineProfile) {
  const remaining = [...profile.points];
  for (const p of profile.points) {
    const i = remaining.findIndex(
      (q) =>
        close(posed(a, p.position), posed(b, q.position)) &&
        close(posed(a, p.normal, true), posed(b, q.normal, true)),
    );
    if (i < 0) return false;
    remaining.splice(i, 1);
  }
  return remaining.length === 0;
}

function equivalent(a: Command, b: Command, profiles: Record<string, LineProfile>) {
  if (a.kind === 'ball' && b.kind === 'ball')
    return attrs(a.frame, b.frame) && orientation(a.frame, b.frame);
  if (a.kind !== 'segment' || b.kind !== 'segment' || a.profile !== b.profile) return false;
  const round = a.profile === 'LINK_PROFILE' || a.profile === 'BOND_PROFILE';
  const profile = profiles[a.profile ?? ''];
  const endpoints = (x: Frame, y: Frame, u: Frame, v: Frame) =>
    attrs(x, u) &&
    attrs(y, v) &&
    (round && profile
      ? section(x, u, profile) && section(y, v, profile)
      : orientation(x, u) && orientation(y, v));
  return endpoints(a.from, a.to, b.from, b.to) || (round && endpoints(a.from, a.to, b.to, b.from));
}

function paths(commands: readonly Command[]) {
  const grouped = new Map<string, Command[]>();
  for (const c of commands) {
    if (c.kind !== 'segment') continue;
    const key = `${c.profile}:${c.path}`;
    const group = grouped.get(key) ?? [];
    group.push(c);
    grouped.set(key, group);
  }
  return [...grouped.values()];
}

interface Baseline {
  file: string;
  sha256: string;
  lines: number;
  codeLines: number;
  view: string[];
  primitives: Command[];
  profiles: Record<string, LineProfile>;
  triangles: number;
  bounds: { lo: number[]; hi: number[] };
}

for (const file of files) {
  it(`[GEO-R057] [GEO-R058] [RND-R119] ${file} is shorter and preserves the captured model`, () => {
    const source = readFileSync(new URL(`public/samples/${file}`, root), 'utf8');
    const baseline = JSON.parse(
      readFileSync(
        new URL(
          `../../fixtures/compact-samples-second/${file.split('/').pop()?.replace('.mdg', '.json')}`,
          import.meta.url,
        ),
        'utf8',
      ),
    ) as Baseline;
    const lines = source.trimEnd().split('\n').length;
    const code = source.split('\n').filter((l) => l.split('//')[0]?.trim()).length;
    expect(baseline.file).toBe(file);
    expect(baseline.sha256).toMatch(/^[a-f0-9]{64}$/);
    expect(lines).toBeLessThan(baseline.lines);
    expect(code).toBeLessThan(baseline.codeLines);
    expect(source).toMatch(/\*\s*(?:\{|[A-Z])/);
    expect(
      source
        .split('\n')
        .filter((l) =>
          /^(camerarule|cameratarget|lightrule|rule CAMERA|rule TARGET|rule LIGHTS| LIGHT )/.test(
            l,
          ),
        ),
    ).toEqual(baseline.view);
    const input = stream(source);
    const remaining = baseline.primitives.filter((c) => c.kind !== 'vertex');
    for (const c of input.commands.filter((c) => c.kind !== 'vertex')) {
      const index = remaining.findIndex((b) => equivalent(c, b, baseline.profiles));
      expect(index, `${file} unmatched ${JSON.stringify(c)}`).toBeGreaterThanOrEqual(0);
      remaining.splice(index, 1);
    }
    expect(remaining).toHaveLength(0);
    const oldPaths = paths(baseline.primitives);
    for (const path of paths(input.commands)) {
      const index = oldPaths.findIndex(
        (previous) =>
          previous.length === path.length &&
          path.every((c, i) => {
            const before = previous[i];
            return before !== undefined && equivalent(c, before, baseline.profiles);
          }),
      );
      expect(index, `${file} path continuity/order`).toBeGreaterThanOrEqual(0);
      oldPaths.splice(index, 1);
    }
    expect(oldPaths).toHaveLength(0);
    const originalVertices = baseline.primitives.filter((c) => c.kind === 'vertex');
    const actualVertices = input.commands.filter((c) => c.kind === 'vertex');
    expect(actualVertices).toHaveLength(originalVertices.length);
    expect(actualVertices.length % 3).toBe(0);
    for (let i = 0; i < originalVertices.length; i++) {
      const a = actualVertices[i];
      const b = originalVertices[i];
      if (!a || !b) throw Error('Missing triangle vertex');
      expect(attrs(a.frame, b.frame)).toBe(true);
      expect(close(posed(a.frame, [0, 0, 1], true), posed(b.frame, [0, 0, 1], true))).toBe(true);
    }

    expect(Object.keys(input.lineProfiles ?? {}).sort()).toEqual(
      Object.keys(baseline.profiles).sort(),
    );
    for (const [name, old] of Object.entries(baseline.profiles)) {
      const actual = input.lineProfiles?.[name];
      if (!actual) throw Error(`Missing profile ${name}`);
      expect([actual.closed, actual.cap, actual.bevel]).toEqual([old.closed, old.cap, old.bevel]);
      expect(actual.contours?.map((c) => [c.closed, c.points.length])).toEqual(
        old.contours?.map((c) => [c.closed, c.points.length]),
      );
      expect(actual.points).toHaveLength(old.points.length);
      const oldPoints = old.contours?.flatMap((c) => c.points) ?? old.points;
      const newPoints = actual.contours?.flatMap((c) => c.points) ?? actual.points;
      expect(newPoints).toHaveLength(oldPoints.length);
      for (let i = 0; i < oldPoints.length; i++) {
        const a = newPoints[i];
        const b = oldPoints[i];
        if (!a || !b) throw Error('Missing profile point');
        expect(close(a.position, b.position), `${file}/${name} point${i}`).toBe(true);
        expect(close(a.normal, b.normal)).toBe(true);
        expect(close(a.color, b.color)).toBe(true);
        expect(close(a.weight, b.weight)).toBe(true);
      }
    }
    const g = geometry(source);
    expect(g.positions.length / 12).toBe(baseline.triangles);
    for (const a of [g.positions, g.normals, g.colors, g.weights])
      expect(a.every(Number.isFinite)).toBe(true);
    for (const k of [0, 1, 2]) {
      const values = Array.from(g.positions).filter((_, i) => i % 4 === k);
      const lo = values.reduce((a, b) => Math.min(a, b), Number.POSITIVE_INFINITY);
      const hi = values.reduce((a, b) => Math.max(a, b), Number.NEGATIVE_INFINITY);
      expect(Math.abs(lo - (baseline.bounds.lo[k] ?? Number.POSITIVE_INFINITY))).toBeLessThan(2e-6);
      expect(Math.abs(hi - (baseline.bounds.hi[k] ?? Number.POSITIVE_INFINITY))).toBeLessThan(2e-6);
    }
    let positions: Float32Array = new Float32Array();
    const view = createModeler({
      backend: {
        resize() {},
        upload(g) {
          positions = g.positions;
        },
        render() {},
        isAvailable: () => true,
        capturePixels: async () => new Uint8Array(),
        dispose() {},
      },
    });
    try {
      expect(view.compile(source)).toMatchObject({ ok: true, diagnostics: [] });
      const first = Buffer.from(positions.buffer).toString('hex');
      view.seek(1);
      view.seek(0);
      expect(Buffer.from(positions.buffer).toString('hex')).toBe(first);
      expect(view.compile(source)).toMatchObject({ ok: true, diagnostics: [] });
      expect(Buffer.from(positions.buffer).toString('hex')).toBe(first);
      const raised = source.replace(/^maxiter (\d+)$/m, (_, n) => `maxiter ${Number(n) * 2}`);
      expect(raised).not.toBe(source);
      const high = geometry(raised);
      for (const key of ['positions', 'normals', 'colors', 'weights', 'bones'] as const)
        expect(Buffer.from(high[key].buffer).equals(Buffer.from(g[key].buffer))).toBe(true);
    } finally {
      view.dispose();
    }
    const catalog = readFileSync(new URL('src/sample-library.ts', root), 'utf8');
    expect(catalog).toContain(`'${file}'`);
    const report = readFileSync(new URL('public/samples/COMPACTION-SECOND.md', root), 'utf8');
    expect(report).toContain(`| \`${file}\` | ${baseline.lines} | ${lines} |`);
    expect(report).toContain(`| \`${file}\` | ${baseline.codeLines} | ${code} |`);
  }, 30000);
}
