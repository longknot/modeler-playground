import { createHash } from 'node:crypto';
import { readFileSync, readdirSync } from 'node:fs';
import { expect, it } from 'vitest';
import type { GeometryBuffers } from '../../../../modeler-v2/src/geometry/types.js';
import { createModeler } from '../../../../modeler-v2/src/index.js';
import type { RenderFrame } from '../../../../modeler-v2/src/render/types.js';

const files = [
  ['01-orbital-ring-station', 'STATION', 'HABITAT_POD', false],
  ['02-deep-space-explorer', 'EXPLORER', 'ENGINE', false],
  ['03-warp-gate', 'PORTAL', 'GATE_SEGMENT', false],
  ['04-neon-megacity', 'TOWER', 'TOWER', true],
  ['05-fusion-reactor', 'CAGE', 'COIL', false],
  ['06-survey-mech', 'MECH', 'LEG', false],
  ['07-lunar-outpost', 'OUTPOST', 'HABITAT', false],
  ['08-dyson-swarm', 'ORBIT_A', 'COLLECTOR', false],
  ['09-quantum-computer', 'CRYOSTAT', 'PLATE', false],
  ['10-holographic-star-map', 'CONSTELLATION', 'CONSTELLATION', true],
] as const;

const root = new URL('../../../', import.meta.url);

const hashes = new Set<string>();

for (const [file, rule, child, recursive] of files) {
  it(`[GEO-R049] [GEO-R050] [RND-R115] ${file} is bounded, deterministic and framed`, () => {
    const source = readFileSync(new URL(`public/samples/sci-fi/${file}.mdg`, root), 'utf8');
    const catalog = readFileSync(new URL('src/sample-library.ts', root), 'utf8');
    const readme = readFileSync(new URL('public/samples/sci-fi/README.md', root), 'utf8');
    expect(catalog).toContain(`'sci-fi/${file}.mdg'`);
    expect(readFileSync(new URL('src/main.ts', root), 'utf8')).toContain(
      'SAMPLES.find((name) => name === requestedSample)',
    );
    expect(readme).toContain(`${file}.mdg`);
    expect(source).toMatch(/\/\/ Sci-fi:/);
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
      expect(view.compile(source.replace(/^maxiter 6000$/m, 'maxiter 12000'))).toMatchObject({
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

it('[GEO-R049] [GEO-R050] the sci-fi collection has exactly ten distinct models', () => {
  const paths = readdirSync(new URL('public/samples/sci-fi/', root))
    .filter((s) => s.endsWith('.mdg'))
    .sort();
  expect(paths).toEqual(files.map(([f]) => `${f}.mdg`).sort());
  expect(hashes.size).toBe(10);
});
