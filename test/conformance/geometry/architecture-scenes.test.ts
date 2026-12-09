import { createHash } from 'node:crypto';
import { readFileSync, readdirSync } from 'node:fs';
import { expect, it } from 'vitest';
import type { GeometryBuffers } from '../../../../modeler-v2/src/geometry/types.js';
import { createModeler } from '../../../../modeler-v2/src/index.js';
import type { RenderFrame } from '../../../../modeler-v2/src/render/types.js';
import { stream } from '../../../../modeler-v2/test/conformance/geometry/linerule-helpers.js';

const files = [
  ['01-spiral-terrace-tower', 'TERRACE_TOWER', 'FLOORS', false],
  ['02-desert-courtyard-riad', 'RIAD', 'ARCADES', false],
  ['03-cliffside-dwellings', 'CLIFF_VILLAGE', 'POD_ROW', false],
  ['04-lotus-pavilion', 'PAVILION', 'PETAL_ROOF', false],
  ['05-suspension-footbridge', 'BRIDGE', 'CABLE_SIDE', false],
  ['06-brutalist-library', 'LIBRARY', 'BOOK_STACK', false],
  ['07-bamboo-canopy-market', 'MARKET', 'MARKET_ROW', false],
  ['08-tidal-observatory', 'OBSERVATORY', 'DRUM', false],
  ['09-cascading-hanging-gardens', 'GARDENS', 'TIERS', false],
  ['10-hyperboloid-atrium', 'ATRIUM', 'DIAGRID', false],
] as const;

const root = new URL('../../../', import.meta.url);

const hashes = new Set<string>();

for (const [file, rule, child, recursive] of files) {
  it(`[GEO-R059] [GEO-R060] [RND-R120] ${file} is bounded, deterministic and framed`, () => {
    const source = readFileSync(new URL(`public/samples/architecture/${file}.mdg`, root), 'utf8');
    const catalog = readFileSync(new URL('src/sample-library.ts', root), 'utf8');
    const readme = readFileSync(new URL('public/samples/architecture/README.md', root), 'utf8');
    expect(catalog).toContain(`'architecture/${file}.mdg'`);
    expect(readFileSync(new URL('src/main.ts', root), 'utf8')).toContain(
      'SAMPLES.find((name) => name === requestedSample)',
    );
    expect(readme).toContain(`${file}.mdg`);
    expect(source).toMatch(/\/\/ Architecture:/);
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

it('[GEO-R059] [GEO-R060] the architecture collection has exactly ten distinct models', () => {
  const paths = readdirSync(new URL('public/samples/architecture/', root))
    .filter((s) => s.endsWith('.mdg'))
    .sort();
  expect(paths).toEqual(files.map(([f]) => `${f}.mdg`).sort());
  expect(hashes.size).toBe(10);
});

const witnesses = [
  ['01-spiral-terrace-tower', { FLOOR_SLAB_PROFILE: 9, BALUSTRADE_POST_PROFILE: 72 }, 0, 0],
  ['02-desert-courtyard-riad', { ARCH_FRAME_PROFILE: 16, FOUNTAIN_BOWL_PROFILE: 1 }, 0, 0],
  [
    '03-cliffside-dwellings',
    { POD_SHELL_PROFILE: 6, BALCONY_PROFILE: 6, CLIFF_TIER_PROFILE: 3 },
    0,
    0,
  ],
  ['04-lotus-pavilion', { PAVILION_COLUMN_PROFILE: 8 }, 96, 0],
  ['05-suspension-footbridge', { CABLE_PROFILE: 48, HANGER_PROFILE: 18 }, 0, 0],
  ['06-brutalist-library', { STACK_BODY_PROFILE: 3, SUN_FIN_PROFILE: 36, STEP_PROFILE: 7 }, 0, 0],
  ['07-bamboo-canopy-market', { TREE_COLUMN_PROFILE: 12 }, 144, 0],
  ['08-tidal-observatory', { DRUM_FIN_PROFILE: 24, PIER_POST_PROFILE: 12 }, 0, 1],
  ['09-cascading-hanging-gardens', { GARDEN_SLAB_PROFILE: 5, TREE_CROWN_PROFILE: 60 }, 0, 0],
  [
    '10-hyperboloid-atrium',
    { DIAGRID_PROFILE: 48, FLOOR_RING_PROFILE: 6, OCULUS_PROFILE: 1 },
    0,
    0,
  ],
] as const;

for (const [file, profiles, vertices, balls] of witnesses) {
  it(`[GEO-R060] ${file} emits distinct architectural components`, () => {
    const source = readFileSync(new URL(`public/samples/architecture/${file}.mdg`, root), 'utf8');
    const input = stream(source);
    expect(source).toMatch(/\*\s*(?:\{|[A-Z])/);
    for (const [profile, count] of Object.entries(profiles)) {
      const parts = input.commands.filter((c) => c.kind === 'segment' && c.profile === profile);
      expect(parts, profile).toHaveLength(count);
      const centers = new Set(
        parts.map((c) => {
          if (c.kind !== 'segment') throw Error('segment');
          expect(
            Math.hypot(...c.to.position.map((v, i) => v - (c.from.position[i] ?? 0))),
          ).toBeGreaterThan(1e-6);
          return c.from.position
            .map((v, i) => Math.round((v + (c.to.position[i] ?? 0)) * 5e5))
            .join(',');
        }),
      );
      expect(centers.size, `${profile} unique placements`).toBe(count);
    }
    if (file === '05-suspension-footbridge') {
      const cables = input.commands.filter(
        (c) => c.kind === 'segment' && c.profile === 'CABLE_PROFILE',
      );
      const paths = new Map<number | undefined, typeof cables>();
      for (const c of cables) {
        if (c.kind !== 'segment') throw Error('cable');
        const path = paths.get(c.path) ?? [];
        path.push(c);
        paths.set(c.path, path);
      }
      expect(paths.size).toBe(2);
      for (const path of paths.values()) {
        expect(path).toHaveLength(24);
        for (let i = 1; i < path.length; i++) {
          const a = path[i - 1];
          const b = path[i];
          if (!a || !b || a.kind !== 'segment' || b.kind !== 'segment') throw Error('cable path');
          expect(
            Math.hypot(...a.to.position.map((v, k) => v - (b.from.position[k] ?? 0))),
          ).toBeLessThan(1e-8);
        }
      }
      const hangers = input.commands.filter(
        (c) => c.kind === 'segment' && c.profile === 'HANGER_PROFILE',
      );
      for (const c of hangers)
        if (c.kind === 'segment') {
          expect(c.to.position[0]).toBeCloseTo(c.from.position[0], 8);
          expect(c.to.position[2]).toBeCloseTo(c.from.position[2], 8);
          expect(c.to.position[1]).toBeGreaterThan(c.from.position[1]);
        }
    }
    if (file === '10-hyperboloid-atrium') {
      const rods = input.commands.filter(
        (c) => c.kind === 'segment' && c.profile === 'DIAGRID_PROFILE',
      );
      let clockwise = 0;
      for (const c of rods)
        if (c.kind === 'segment') {
          const a = c.from.position;
          const b = c.to.position;
          expect(a[1]).toBeCloseTo(0.15, 8);
          expect(b[1]).toBeCloseTo(3.75, 8);
          expect(Math.hypot(a[0], a[2])).toBeCloseTo(1.2, 8);
          expect(Math.hypot(b[0], b[2])).toBeCloseTo(1.2, 8);
          expect((a[0] * b[0] + a[2] * b[2]) / 1.44).toBeCloseTo(
            Math.cos((110 * Math.PI) / 180),
            8,
          );
          if (a[0] * b[2] - a[2] * b[0] > 0) clockwise++;
        }
      expect(clockwise).toBe(24);
    }
    const faces = input.commands.filter((c) => c.kind === 'vertex');
    expect(faces).toHaveLength(vertices);
    expect(input.commands.filter((c) => c.kind === 'ball')).toHaveLength(balls);
    const centroids = new Set<string>();
    for (let i = 0; i < faces.length; i += 3) {
      const tri = faces.slice(i, i + 3);
      expect(tri).toHaveLength(3);
      centroids.add(
        [0, 1, 2]
          .map((k) => Math.round(tri.reduce((sum, v) => sum + (v.frame.position[k] ?? 0), 0) * 1e6))
          .join(','),
      );
    }
    expect(centroids.size).toBe(vertices / 3);
  });
}
