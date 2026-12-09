import { createHash } from 'node:crypto';
import { readFileSync, readdirSync } from 'node:fs';
import { expect, it } from 'vitest';
import type { GeometryBuffers } from '../../../../modeler-v2/src/geometry/types.js';
import { createModeler } from '../../../../modeler-v2/src/index.js';
import type { RenderFrame } from '../../../../modeler-v2/src/render/types.js';
import { stream } from '../../../../modeler-v2/test/conformance/geometry/linerule-helpers.js';

const files = [
  ['01-water-hydrogen-bonds', 'WATER_CLUSTER', 'WATER', false],
  ['02-methane-tetrahedron', 'METHANE', 'HYDROGEN', false],
  ['03-benzene-ring', 'BENZENE', 'CARBON_RING', false],
  ['04-ethanol', 'ETHANOL', 'OXYGEN', false],
  ['05-buckminsterfullerene', 'FULLERENE', 'CARBON', false],
  ['06-diamond-cubic', 'DIAMOND', 'LATTICE_ATOMS', false],
  ['07-graphene-sheet', 'GRAPHENE', 'LATTICE_ATOMS', false],
  ['08-sodium-chloride', 'SALT', 'LATTICE_ATOMS', false],
  ['09-silicon-carbide', 'SIC', 'LATTICE_ATOMS', false],
  ['10-hexaamminecobalt', 'COMPLEX', 'AMMINE', false],
] as const;

const root = new URL('../../../', import.meta.url);

const hashes = new Set<string>();

for (const [file, rule, child, recursive] of files) {
  it(`[GEO-R053] [GEO-R054] [RND-R117] ${file} is bounded, deterministic and framed`, () => {
    const source = readFileSync(new URL(`public/samples/chemistry/${file}.mdg`, root), 'utf8');
    const catalog = readFileSync(new URL('src/sample-library.ts', root), 'utf8');
    const readme = readFileSync(new URL('public/samples/chemistry/README.md', root), 'utf8');
    expect(catalog).toContain(`'chemistry/${file}.mdg'`);
    expect(readFileSync(new URL('src/main.ts', root), 'utf8')).toContain(
      'SAMPLES.find((name) => name === requestedSample)',
    );
    expect(readme).toContain(`${file}.mdg`);
    expect(source).toMatch(/\/\/ Chemistry:/);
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

it('[GEO-R053] [GEO-R054] the chemistry collection has exactly ten distinct models', () => {
  const paths = readdirSync(new URL('public/samples/chemistry/', root))
    .filter((s) => s.endsWith('.mdg'))
    .sort();
  expect(paths).toEqual(files.map(([f]) => `${f}.mdg`).sort());
  expect(hashes.size).toBe(10);
});

type Point = readonly [number, number, number];

const palette: Record<string, readonly number[]> = {
  H: [0.92, 0.95, 0.98],
  C: [0.3, 0.36, 0.43],
  N: [0.12, 0.35, 0.92],
  O: [0.95, 0.16, 0.12],
  Si: [0.12, 0.75, 0.53],
  Na: [0.59, 0.3, 0.86],
  Cl: [0.15, 0.76, 0.25],
  Co: [0.85, 0.28, 0.58],
};

const read = (file: string) =>
  readFileSync(new URL(`public/samples/chemistry/${file}.mdg`, root), 'utf8');

const key = (p: readonly number[]) => p.map((x) => Math.round(x * 1e6)).join(',');

const distance = (a: Point, b: Point) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);

const dot = (a: Point, b: Point) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

const minus = (a: Point, b: Point): Point => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];

const unit = (a: Point): Point => {
  const l = Math.hypot(...a);
  return [a[0] / l, a[1] / l, a[2] / l];
};

const cross = (a: Point, b: Point): Point => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];

function item<T>(p: readonly T[], i: number): T {
  const v = p[i];
  if (v === undefined) throw Error('Missing witness');
  return v;
}

function model(file: string, source = read(file)) {
  const input = stream(source);
  const atoms = input.commands
    .filter((c) => c.kind === 'ball')
    .map((c) => {
      const element = Object.entries(palette).find(([, color]) =>
        color.every((v, i) => Math.abs(v - (c.frame.color[i] ?? 0)) < 1e-8),
      )?.[0];
      if (!element) throw Error(`Unknown atom color ${c.frame.color}`);
      return { p: c.frame.position, element };
    });
  const bonds = input.commands.filter((c) => c.kind === 'segment' && c.profile === 'BOND_PROFILE');
  const adjacency = atoms.map(() => new Set<number>());
  const edges = new Set<string>();
  for (const c of bonds) {
    if (c.kind !== 'segment') throw Error('bond');
    const a = atoms.findIndex((v) => distance(v.p, c.from.position) < 1e-7);
    const b = atoms.findIndex((v) => distance(v.p, c.to.position) < 1e-7);
    expect(a, `${file} bond start`).toBeGreaterThanOrEqual(0);
    expect(b, `${file} bond end`).toBeGreaterThanOrEqual(0);
    expect(a).not.toBe(b);
    const edge = [a, b].sort((a, b) => a - b).join(',');
    expect(edges.has(edge), `${file} duplicate bond`).toBe(false);
    edges.add(edge);
    item(adjacency, a).add(b);
    item(adjacency, b).add(a);
  }
  const formula: Record<string, number> = {};
  for (const a of atoms) formula[a.element] = (formula[a.element] ?? 0) + 1;
  expect(new Set(atoms.map((a) => key(a.p))).size).toBe(atoms.length);
  return { input, atoms, bonds, adjacency, edges, formula };
}

function tetrahedral(m: ReturnType<typeof model>, i: number) {
  const p = item(m.atoms, i).p;
  const directions = [...item(m.adjacency, i)].map((j) => unit(minus(item(m.atoms, j).p, p)));
  expect(directions).toHaveLength(4);
  for (let a = 0; a < 4; a++)
    for (let b = a + 1; b < 4; b++)
      expect(dot(item(directions, a), item(directions, b))).toBeCloseTo(-1 / 3, 6);
}

function nearestGraph(m: ReturnType<typeof model>, length: number) {
  const expected = new Set<string>();
  for (let i = 0; i < m.atoms.length; i++)
    for (let j = i + 1; j < m.atoms.length; j++)
      if (Math.abs(distance(item(m.atoms, i).p, item(m.atoms, j).p) - length) < 1e-7)
        expected.add([i, j].join(','));
  expect([...m.edges].sort()).toEqual([...expected].sort());
}

it('[GEO-R054] emits three bent water molecules with six primary bonds and separate dashed guides', () => {
  const m = model('01-water-hydrogen-bonds');
  expect(m.formula).toEqual({ O: 3, H: 6 });
  expect(m.bonds).toHaveLength(6);
  for (const [i, a] of m.atoms.entries()) {
    const neighbors = [...item(m.adjacency, i)];
    expect(neighbors).toHaveLength(a.element === 'O' ? 2 : 1);
    if (a.element === 'O') {
      const dirs = neighbors.map((j) => unit(minus(item(m.atoms, j).p, a.p)));
      expect((Math.acos(dot(item(dirs, 0), item(dirs, 1))) * 180) / Math.PI).toBeCloseTo(104.5, 6);
    }
  }
  expect(
    m.input.commands.filter((c) => c.kind === 'segment' && c.profile === 'HBOND_PROFILE'),
  ).toHaveLength(12);
});

it('[GEO-R054] emits tetrahedral methane and an idealized ethanol molecular graph', () => {
  const methane = model('02-methane-tetrahedron');
  expect(methane.formula).toEqual({ C: 1, H: 4 });
  expect(methane.bonds).toHaveLength(4);
  const c = methane.atoms.findIndex((a) => a.element === 'C');
  tetrahedral(methane, c);
  const lengths = [...item(methane.adjacency, c)].map((j) =>
    distance(item(methane.atoms, c).p, item(methane.atoms, j).p),
  );
  expect(Math.max(...lengths) - Math.min(...lengths)).toBeLessThan(1e-8);
  const ethanol = model('04-ethanol');
  expect(ethanol.formula).toEqual({ C: 2, H: 6, O: 1 });
  expect(ethanol.bonds).toHaveLength(8);
  for (const [i, a] of ethanol.atoms.entries()) {
    if (a.element === 'C') tetrahedral(ethanol, i);
    if (a.element === 'H') expect(item(ethanol.adjacency, i).size).toBe(1);
    if (a.element === 'O') {
      const n = [...item(ethanol.adjacency, i)];
      expect(n).toHaveLength(2);
      const u = unit(minus(item(ethanol.atoms, item(n, 0)).p, a.p));
      const v = unit(minus(item(ethanol.atoms, item(n, 1)).p, a.p));
      expect((Math.acos(dot(u, v)) * 180) / Math.PI).toBeCloseTo(108.5, 6);
    }
  }
});

it('[GEO-R054] emits a planar C6H6 hexagon with three separate Kekule rails', () => {
  const m = model('03-benzene-ring');
  expect(m.formula).toEqual({ C: 6, H: 6 });
  expect(m.bonds).toHaveLength(12);
  expect(m.atoms.every((a) => Math.abs(a.p[2]) < 1e-8)).toBe(true);
  for (const [i, a] of m.atoms.entries()) {
    const n = [...item(m.adjacency, i)];
    expect(n).toHaveLength(a.element === 'C' ? 3 : 1);
    if (a.element === 'C') {
      const carbons = n.filter((j) => item(m.atoms, j).element === 'C');
      expect(carbons).toHaveLength(2);
      const u = unit(minus(item(m.atoms, item(carbons, 0)).p, a.p));
      const v = unit(minus(item(m.atoms, item(carbons, 1)).p, a.p));
      expect(dot(u, v)).toBeCloseTo(-0.5, 7);
    }
  }
  expect(
    m.input.commands.filter((c) => c.kind === 'segment' && c.profile === 'DOUBLE_PROFILE'),
  ).toHaveLength(3);
});

it('[GEO-R054] emits the C60 trivalent cage with twelve pentagonal and twenty hexagonal supporting faces', () => {
  const m = model('05-buckminsterfullerene');
  expect(m.formula).toEqual({ C: 60 });
  expect(m.edges.size).toBe(90);
  expect(m.adjacency.every((a) => a.size === 3)).toBe(true);
  const faces = new Map<string, number>();
  for (let i = 0; i < 60; i++) {
    const p = item(m.atoms, i).p;
    const n = [...item(m.adjacency, i)];
    for (let j = 0; j < n.length; j++)
      for (let k = j + 1; k < n.length; k++) {
        const a = item(m.atoms, item(n, j)).p;
        const b = item(m.atoms, item(n, k)).p;
        let normal = unit(cross(minus(a, p), minus(b, p)));
        let d = dot(normal, p);
        if (d < 0) {
          normal = [-normal[0], -normal[1], -normal[2]];
          d = -d;
        }
        if (m.atoms.some((v) => dot(normal, v.p) > d + 1e-7)) continue;
        const on = m.atoms.flatMap((v, id) => (Math.abs(dot(normal, v.p) - d) < 1e-7 ? [id] : []));
        faces.set(on.join(','), on.length);
      }
  }
  expect(faces.size).toBe(32);
  expect([...faces.values()].filter((n) => n === 5)).toHaveLength(12);
  expect([...faces.values()].filter((n) => n === 6)).toHaveLength(20);
});

it('[GEO-R054] emits finite diamond, graphene and 3C-SiC nearest-neighbor graphs with correct interior geometry', () => {
  for (const [file, formula] of [
    ['06-diamond-cubic', { C: 64 }],
    ['09-silicon-carbide', { Si: 32, C: 32 }],
  ] as const) {
    const m = model(file);
    expect(m.formula).toEqual(formula);
    nearestGraph(m, (1.6 * Math.sqrt(3)) / 4);
    expect(m.adjacency.every((a) => a.size <= 4)).toBe(true);
    const interior = m.atoms.findIndex((a) => distance(a.p, [0.2, 0.2, 0.2]) < 1e-7);
    expect(interior).toBeGreaterThanOrEqual(0);
    tetrahedral(m, interior);
    if (file === '09-silicon-carbide')
      for (let i = 0; i < m.atoms.length; i++)
        for (const j of item(m.adjacency, i))
          expect(item(m.atoms, i).element).not.toBe(item(m.atoms, j).element);
  }
  const graphene = model('07-graphene-sheet');
  expect(graphene.formula).toEqual({ C: 32 });
  nearestGraph(graphene, 0.6);
  expect(graphene.atoms.every((a) => Math.abs(a.p[2]) < 1e-8)).toBe(true);
  expect(graphene.adjacency.every((a) => a.size <= 3)).toBe(true);
  const interior = graphene.adjacency.findIndex((a) => a.size === 3);
  expect(interior).toBeGreaterThanOrEqual(0);
  const p = item(graphene.atoms, interior).p;
  const dirs = [...item(graphene.adjacency, interior)].map((j) =>
    unit(minus(item(graphene.atoms, j).p, p)),
  );
  for (let i = 0; i < 3; i++)
    for (let j = i + 1; j < 3; j++) expect(dot(item(dirs, i), item(dirs, j))).toBeCloseTo(-0.5, 7);
});

it('[GEO-R054] emits balanced rock salt with 144 heteronuclear links and sixfold interior coordination', () => {
  const m = model('08-sodium-chloride');
  expect(m.formula).toEqual({ Na: 32, Cl: 32 });
  expect(m.edges.size).toBe(144);
  nearestGraph(m, 1);
  const histogram: Record<number, number> = {};
  for (const a of m.adjacency) histogram[a.size] = (histogram[a.size] ?? 0) + 1;
  expect(histogram).toEqual({ 3: 8, 4: 24, 5: 24, 6: 8 });
  for (let i = 0; i < m.atoms.length; i++)
    for (const j of item(m.adjacency, i))
      expect(item(m.atoms, i).element).not.toBe(item(m.atoms, j).element);
});

it('[GEO-R054] uses real continuation for unique cells rather than overlapping repeated atoms', () => {
  for (const [file, count] of [
    ['07-graphene-sheet', 32],
    ['08-sodium-chloride', 64],
    ['09-silicon-carbide', 64],
  ] as const) {
    const source = read(file);
    const intact = stream(source).commands.filter((c) => c.kind === 'ball');
    expect(new Set(intact.map((c) => key(c.frame.position))).size).toBe(count);
    const broken = source.replace(/^(\s*)\\(?=\s*(?:CELL|ROW|LAYER))/gm, '$1');
    expect(broken).not.toBe(source);
    const atoms = stream(broken).commands.filter((c) => c.kind === 'ball');
    expect(new Set(atoms.map((c) => key(c.frame.position))).size).toBeLessThan(count);
  }
});

it('[GEO-R054] emits a 25-atom hexaamminecobalt cation with octahedral donor geometry', () => {
  const m = model('10-hexaamminecobalt');
  expect(m.formula).toEqual({ Co: 1, N: 6, H: 18 });
  expect(m.edges.size).toBe(24);
  const co = m.atoms.findIndex((a) => a.element === 'Co');
  const p = item(m.atoms, co).p;
  const n = [...item(m.adjacency, co)];
  expect(n).toHaveLength(6);
  const directions = n.map((i) => unit(minus(item(m.atoms, i).p, p)));
  let opposite = 0;
  for (let i = 0; i < 6; i++)
    for (let j = i + 1; j < 6; j++) {
      const d = dot(item(directions, i), item(directions, j));
      if (d < -0.5) {
        expect(d).toBeCloseTo(-1, 7);
        opposite++;
      } else expect(d).toBeCloseTo(0, 7);
    }
  expect(opposite).toBe(3);
  for (const i of n) {
    expect(item(m.atoms, i).element).toBe('N');
    tetrahedral(m, i);
  }
});
