import { createHash } from 'node:crypto';
import { readFileSync, readdirSync } from 'node:fs';
import { expect, it } from 'vitest';
import type { GeometryBuffers } from '../../../../modeler-v2/src/geometry/types.js';
import { createModeler } from '../../../../modeler-v2/src/index.js';
import { rotateVector } from '../../../../modeler-v2/src/math/quaternions.js';
import type { RenderFrame } from '../../../../modeler-v2/src/render/types.js';
import { stream } from '../../../../modeler-v2/test/conformance/geometry/linerule-helpers.js';

const files = [
  ['01-seed-of-life', 'SEED', 'CIRCLE', false],
  ['02-flower-of-life', 'FLOWER', 'CIRCLE', false],
  ['03-vesica-piscis', 'VESICA', 'LENS', false],
  ['04-metatrons-cube', 'METATRON', 'CONNECTORS', false],
  ['05-merkaba-star-tetrahedron', 'MERKABA', 'TETRA_A', false],
  ['06-platonic-solids', 'PLATONIC_GALLERY', 'DODECA_DISPLAY', false],
  ['07-golden-spiral', 'GOLDEN_STUDY', 'SPIRAL', false],
  ['08-toroidal-weave', 'TOROIDAL_FIELD', 'FLOW_LINE', false],
  ['09-sierpinski-tetrahedron', 'GASKET', 'LEVEL_3', false],
  ['10-yantra-inspired-relief', 'YANTRA', 'TRIANGLES', false],
] as const;

const root = new URL('../../../', import.meta.url);

const hashes = new Set<string>();

for (const [file, rule, child, recursive] of files) {
  it(`[GEO-R051] [GEO-R052] [RND-R116] ${file} is bounded, deterministic and framed`, () => {
    const source = readFileSync(
      new URL(`public/samples/sacred-geometry/${file}.mdg`, root),
      'utf8',
    );
    const catalog = readFileSync(new URL('src/sample-library.ts', root), 'utf8');
    const readme = readFileSync(new URL('public/samples/sacred-geometry/README.md', root), 'utf8');
    expect(catalog).toContain(`'sacred-geometry/${file}.mdg'`);
    expect(readFileSync(new URL('src/main.ts', root), 'utf8')).toContain(
      'SAMPLES.find((name) => name === requestedSample)',
    );
    expect(readme).toContain(`${file}.mdg`);
    expect(source).toMatch(/\/\/ Sacred geometry:/);
    expect(source).not.toMatch(/\bMATERIAL\s*\{/);
    expect(source).toMatch(/\/\/ Construction:/);
    expect(source).toMatch(/\/\/ Bound:/);
    const body = source.split(`rule ${rule} {`)[1]?.split(/\nrule /)[0];
    expect(body).toMatch(new RegExp(`\\b${child} \\{`));
    if (recursive) {
      expect(source).toMatch(/minsize 0\.[0-9]*[1-9]/);
      expect(body).toMatch(new RegExp(`${child} \\{[^}]*s 0?\\.[0-9]+`));
    }
    let geometry: GeometryBuffers | undefined;
    let frame: RenderFrame | undefined;
    const view = createModeler({
      backend: {
        resize() {},
        upload(g) {
          geometry = g;
        },
        render(f) {
          frame = f;
        },
        isAvailable: () => true,
        capturePixels: async () => new Uint8Array(),
        dispose() {},
      },
    });
    try {
      const compiled = view.compile(source);
      expect(compiled, JSON.stringify(compiled)).toMatchObject({ ok: true, diagnostics: [] });
      if (!geometry) throw Error('No geometry');
      const initial = geometry.positions.slice();
      const buffers = [
        geometry.positions,
        geometry.normals,
        geometry.colors,
        geometry.weights,
        geometry.bones,
      ].map((a) => Buffer.from(new Uint8Array(a.buffer)));
      expect(initial.length).toBeGreaterThan(0);
      expect(initial.length % 12).toBe(0);
      expect(initial.length / 12).toBeLessThan(150000);
      for (const a of [geometry.positions, geometry.normals, geometry.colors, geometry.weights])
        expect(a.every(Number.isFinite)).toBe(true);
      const min: [number, number, number] = [
        Number.POSITIVE_INFINITY,
        Number.POSITIVE_INFINITY,
        Number.POSITIVE_INFINITY,
      ];
      const max: [number, number, number] = [
        Number.NEGATIVE_INFINITY,
        Number.NEGATIVE_INFINITY,
        Number.NEGATIVE_INFINITY,
      ];
      for (let i = 0; i < initial.length; i += 4)
        for (const axis of [0, 1, 2] as const) {
          min[axis] = Math.min(min[axis], initial[i + axis] ?? 0);
          max[axis] = Math.max(max[axis], initial[i + axis] ?? 0);
        }
      for (const [w, h] of [
        [600, 600],
        [960, 540],
      ] as const) {
        view.resize(w, h, 1);
        if (!frame) throw Error('No frame');
        expect(frame.lights?.length).toBeGreaterThan(0);
        const m = frame.viewProjection;
        for (const x of [min[0], max[0]])
          for (const y of [min[1], max[1]])
            for (const z of [min[2], max[2]]) {
              const clipW = (m[3] ?? 0) * x + (m[7] ?? 0) * y + (m[11] ?? 0) * z + (m[15] ?? 0);
              expect(clipW).toBeGreaterThan(0);
              for (const axis of [0, 1, 2] as const) {
                const ndc =
                  ((m[axis] ?? 0) * x +
                    (m[axis + 4] ?? 0) * y +
                    (m[axis + 8] ?? 0) * z +
                    (m[axis + 12] ?? 0)) /
                  clipW;
                expect(Math.abs(ndc), `${file} clip axis ${axis}: ${ndc}`).toBeLessThan(1);
              }
            }
      }
      view.seek(1);
      view.seek(0);
      expect(Buffer.from(geometry.positions.buffer).equals(Buffer.from(initial.buffer))).toBe(true);
      expect(view.compile(source)).toMatchObject({ ok: true, diagnostics: [] });
      expect(Buffer.from(geometry.positions.buffer).equals(Buffer.from(initial.buffer))).toBe(true);
      hashes.add(createHash('sha256').update(new Uint8Array(initial.buffer)).digest('hex'));
      const raised = source.replace(/^maxiter 6000$/m, 'maxiter 12000');
      expect(raised).not.toBe(source);
      expect(view.compile(raised)).toMatchObject({
        ok: true,
        diagnostics: [],
      });
      for (const [i, a] of [
        geometry.positions,
        geometry.normals,
        geometry.colors,
        geometry.weights,
        geometry.bones,
      ].entries())
        expect(Buffer.from(a.buffer).equals(buffers[i] ?? Buffer.alloc(0))).toBe(true);
    } finally {
      view.dispose();
    }
  }, 30000);
}

it('[GEO-R051] [GEO-R052] the sacred-geometry collection has exactly ten distinct models', () => {
  const paths = readdirSync(new URL('public/samples/sacred-geometry/', root))
    .filter((s) => s.endsWith('.mdg'))
    .sort();
  expect(paths).toEqual(files.map(([f]) => `${f}.mdg`).sort());
  expect(hashes.size).toBe(10);
});

type Point = readonly [number, number, number];

const scene = (name: string, shape?: string) => {
  const s = readFileSync(new URL(`public/samples/sacred-geometry/${name}.mdg`, root), 'utf8');
  return shape ? s.replace('startshape SCENE', `startshape ${shape}`) : s;
};

const segments = (s: string, p: string) =>
  stream(s).commands.filter((c) => c.kind === 'segment' && c.profile === p);

const pointKey = (p: readonly number[]) => p.map((v) => Math.round(v * 1e6)).join(',');

const distance = (a: Point, b: Point) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);

const origin: Point = [0, 0, 0];

function item<T>(p: readonly T[], i: number): T {
  const v = p[i];
  if (v === undefined) throw Error('Missing witness');
  return v;
}

it('[GEO-R052] places the seven and nineteen equal-circle center lattices from emitted frames', () => {
  for (const [name, shape, count, flower] of [
    ['01-seed-of-life', 'SEED', 7, false],
    ['02-flower-of-life', 'FLOWER', 19, true],
  ] as const) {
    const lines = segments(scene(name, shape), 'CIRCLE_PROFILE');
    const first = new Map<number, (typeof lines)[number]>();
    for (const c of lines)
      if (c.kind === 'segment') first.set(c.path ?? -1, first.get(c.path ?? -1) ?? c);
    expect(first.size).toBe(count);
    expect(lines).toHaveLength(count * 96);
    const actual = new Set<string>();
    for (const c of first.values()) {
      if (c.kind !== 'segment') throw Error('segment');
      const radial = rotateVector(c.from.orientation, [1, 0, 0]);
      actual.add(pointKey(c.from.position.map((v, i) => v - (radial[i] ?? 0))));
    }
    const expected = new Set<string>();
    if (flower)
      for (let q = -2; q <= 2; q++)
        for (let r = -2; r <= 2; r++) {
          if (Math.max(Math.abs(q), Math.abs(r), Math.abs(q + r)) <= 2)
            expected.add(pointKey([q + r / 2, (r * Math.sqrt(3)) / 2, 0]));
        }
    else {
      expected.add(pointKey(origin));
      for (let k = 0; k < 6; k++)
        expected.add(pointKey([Math.cos((k * Math.PI) / 3), Math.sin((k * Math.PI) / 3), 0]));
    }
    expect([...actual].sort()).toEqual([...expected].sort());
  }
});

it('[GEO-R052] places a vesica lens on the two unit-circle boundaries with exact intersections', () => {
  const input = stream(scene('03-vesica-piscis', 'LENS'));
  const points = input.lineProfiles?.LENS_PROFILE?.points;
  if (!points) throw Error('lens');
  expect(points).toHaveLength(64);
  let twiceArea = 0;
  for (const [i, p] of points.entries()) {
    const x = p.position[0];
    const y = p.position[1];
    const a = Math.hypot(x + 0.5, y);
    const b = Math.hypot(x - 0.5, y);
    expect(Math.min(Math.abs(a - 1), Math.abs(b - 1))).toBeLessThan(1e-8);
    expect(Math.max(a, b)).toBeLessThan(1 + 1e-8);
    const next = item(points, (i + 1) % points.length).position;
    twiceArea += x * next[1] - next[0] * y;
  }
  for (const sign of [-1, 1])
    expect(
      points.some(
        (p) => Math.hypot(p.position[0], p.position[1] - (sign * Math.sqrt(3)) / 2) < 1e-8,
      ),
    ).toBe(true);
  expect(Math.abs(twiceArea) / 2).toBeCloseTo((2 * Math.PI) / 3 - Math.sqrt(3) / 2, 2);
});

it('[GEO-R052] emits each of the 78 unique edges between the specified thirteen centers', () => {
  const lines = segments(scene('04-metatrons-cube', 'CONNECTORS'), 'LINK_PROFILE');
  expect(lines).toHaveLength(78);
  const points: Point[] = [origin];
  for (const radius of [1, 2])
    for (let k = 0; k < 6; k++)
      points.push([radius * Math.cos((k * Math.PI) / 3), radius * Math.sin((k * Math.PI) / 3), 0]);
  const expected = new Set<string>();
  for (let i = 0; i < points.length; i++)
    for (let j = i + 1; j < points.length; j++)
      expected.add([pointKey(item(points, i)), pointKey(item(points, j))].sort().join('|'));
  const actual = new Set<string>();
  for (const c of lines)
    if (c.kind === 'segment')
      actual.add([pointKey(c.from.position), pointKey(c.to.position)].sort().join('|'));
  expect(actual.size).toBe(78);
  expect([...actual].sort()).toEqual([...expected].sort());
});

it('[GEO-R052] emits five regular solids with the expected vertices, equal edges and face planes', () => {
  for (const [shape, vCount, eCount, fCount, faceSize] of [
    ['TETRA_FACES', 4, 6, 4, 3],
    ['CUBE_FACES', 8, 12, 6, 4],
    ['OCTA_FACES', 6, 12, 8, 3],
    ['DODECA_FACES', 20, 30, 12, 5],
    ['ICOSA_FACES', 12, 30, 20, 3],
  ] as const) {
    const raw = stream(scene('06-platonic-solids', shape))
      .commands.filter((c) => c.kind === 'vertex')
      .map((c) => c.frame.position);
    const unique = [...new Map(raw.map((p) => [pointKey(p), p])).values()];
    expect(unique.length, shape).toBe(vCount);
    for (const p of unique) expect(Math.hypot(...p)).toBeCloseTo(1, 7);
    let edge = Number.POSITIVE_INFINITY;
    for (let i = 0; i < unique.length; i++)
      for (let j = i + 1; j < unique.length; j++)
        edge = Math.min(edge, distance(item(unique, i), item(unique, j)));
    const degrees = unique.map(() => 0);
    let edges = 0;
    for (let i = 0; i < unique.length; i++)
      for (let j = i + 1; j < unique.length; j++)
        if (Math.abs(distance(item(unique, i), item(unique, j)) - edge) < 1e-7) {
          edges++;
          degrees[i] = (degrees[i] ?? 0) + 1;
          degrees[j] = (degrees[j] ?? 0) + 1;
        }
    expect(edges, shape).toBe(eCount);
    expect(degrees.every((d) => d === (2 * eCount) / vCount)).toBe(true);
    const planes = new Map<string, Set<string>>();
    for (let i = 0; i < raw.length; i += 3) {
      const a = item(raw, i);
      const b = item(raw, i + 1);
      const c = item(raw, i + 2);
      const u = b.map((v, j) => v - (a[j] ?? 0));
      const w = c.map((v, j) => v - (a[j] ?? 0));
      const n = [
        item(u, 1) * item(w, 2) - item(u, 2) * item(w, 1),
        item(u, 2) * item(w, 0) - item(u, 0) * item(w, 2),
        item(u, 0) * item(w, 1) - item(u, 1) * item(w, 0),
      ];
      const size = Math.hypot(...n);
      expect(size).toBeGreaterThan(1e-10);
      const normal = n.map((v) => v / size);
      const d = normal.reduce((sum, v, j) => sum + v * (a[j] ?? 0), 0);
      expect(d).toBeGreaterThan(0);
      const key = pointKey([...normal, d]);
      const set = planes.get(key) ?? new Set<string>();
      for (const p of [a, b, c]) set.add(pointKey(p));
      planes.set(key, set);
    }
    expect(planes.size, shape).toBe(fCount);
    expect([...planes.values()].every((s) => s.size === faceSize)).toBe(true);
  }
});

it('[GEO-R052] grows the emitted spiral radius by phi per quarter turn inside a phi-ratio frame', () => {
  const lines = segments(scene('07-golden-spiral', 'SPIRAL'), 'SPIRAL_PROFILE');
  expect(lines).toHaveLength(192);
  const first = item(lines, 0);
  if (first.kind !== 'segment') throw Error('segment');
  let radius = Math.hypot(first.from.position[0], first.from.position[1]);
  const phi = (1 + Math.sqrt(5)) / 2;
  for (let quarter = 1; quarter <= 8; quarter++) {
    const c = item(lines, quarter * 24 - 1);
    if (c.kind !== 'segment') throw Error('segment');
    const next = Math.hypot(c.to.position[0], c.to.position[1]);
    expect(next / radius).toBeCloseTo(phi, 6);
    radius = next;
  }
  const border = segments(scene('07-golden-spiral', 'GOLDEN_FRAME'), 'FRAME_PROFILE');
  expect(border).toHaveLength(4);
  const lengths = border
    .map((c) => (c.kind === 'segment' ? distance(c.from.position, c.to.position) : 0))
    .sort((a, b) => a - b);
  expect(item(lengths, 3) / item(lengths, 0)).toBeCloseTo(phi, 7);
});

it('[GEO-R052] emits 64 finite gasket leaves and the nine inspired triangles with four/five orientations', () => {
  const leaves = stream(scene('09-sierpinski-tetrahedron', 'GASKET')).commands.filter(
    (c) => c.kind === 'vertex',
  );
  expect(leaves).toHaveLength(64 * 12);
  const centers = new Set<string>();
  for (let i = 0; i < leaves.length; i += 12) {
    const unique = [
      ...new Map(
        leaves.slice(i, i + 12).map((c) => [pointKey(c.frame.position), c.frame.position]),
      ).values(),
    ];
    expect(unique).toHaveLength(4);
    centers.add(pointKey([0, 1, 2].map((j) => unique.reduce((s, p) => s + (p[j] ?? 0), 0) / 4)));
  }
  expect(centers.size).toBe(64);
  const triangles = segments(
    scene('10-yantra-inspired-relief', 'TRIANGLES'),
    'YANTRA_LINE_PROFILE',
  );
  expect(triangles).toHaveLength(27);
  const paths = new Map<number, typeof triangles>();
  for (const c of triangles)
    if (c.kind === 'segment') {
      const a = paths.get(c.path ?? -1) ?? [];
      a.push(c);
      paths.set(c.path ?? -1, a);
    }
  expect(paths.size).toBe(9);
  let up = 0;
  let down = 0;
  for (const path of paths.values()) {
    expect(path).toHaveLength(3);
    const a = item(path, 0);
    const last = item(path, 2);
    if (a.kind !== 'segment' || last.kind !== 'segment') throw Error('triangle');
    expect(distance(a.from.position, last.to.position)).toBeLessThan(1e-8);
    const points = path.map((c) => (c.kind === 'segment' ? c.from.position : origin));
    const apex = points.find((p) => Math.abs(p[0]) < 1e-8);
    if (!apex) throw Error('apex');
    const base = points.filter((p) => Math.abs(p[0]) >= 1e-8);
    expect(base).toHaveLength(2);
    expect(item(base, 0)[1]).toBeCloseTo(item(base, 1)[1], 7);
    if (apex[1] > item(base, 0)[1]) up++;
    else down++;
  }
  expect([up, down]).toEqual([4, 5]);
});
