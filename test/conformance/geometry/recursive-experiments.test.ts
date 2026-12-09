import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import type { GeometryBuffers } from '../../../../modeler-v2/src/geometry/types.js';
import { createModeler } from '../../../../modeler-v2/src/index.js';
import type { RenderFrame } from '../../../../modeler-v2/src/render/types.js';

const files = [
  ['01-branching-coral', 'BRANCH', 'BRANCH'],
  ['02-recursive-fern', 'STEM', 'STEM'],
  ['03-romanesco-spires', 'CROWN', 'CROWN'],
  ['04-sierpinski-crystal', 'CRYSTAL', 'CRYSTAL'],
  ['05-infinite-pagoda', 'TOWER', 'TOWER'],
  ['06-chambered-nautilus', 'CHAMBER', 'CHAMBER'],
  ['07-orbital-relays', 'RELAY', 'SATELLITE'],
  ['08-woven-vortex', 'WEAVE', 'STRAND'],
  ['09-terraced-city', 'DISTRICT', 'DISTRICT'],
  ['10-frost-dendrites', 'ARM', 'ARM'],
];

const root = new URL('../../../', import.meta.url);

const signatures = new Set<string>();

for (const [file, rule, child] of files) {
  it(`[GEO-R031] [GEO-R032] [RND-R105] ${file} is a bounded reproducible rule experiment with useful framing`, () => {
    const source = readFileSync(new URL(`public/samples/experimental/${file}.mdg`, root), 'utf8');
    const main = readFileSync(new URL('src/sample-library.ts', root), 'utf8');
    const readme = readFileSync(new URL('public/samples/experimental/README.md', root), 'utf8');
    expect(main).toContain(`'experimental/${file}.mdg'`);
    expect(readFileSync(new URL('src/main.ts', root), 'utf8')).toContain(
      'SAMPLES.find((name) => name === requestedSample)',
    );
    expect(readme).toContain(`${file}.mdg`);
    expect(source).toMatch(/\/\/ Experiment:/);
    expect(source).toMatch(/\/\/ Bound:/);
    expect(source).toMatch(new RegExp(`rule ${rule} \\{[^}]*`));
    // Rule bodies contain nested transform braces; stop at the next rule declaration.
    const body = source.split(`rule ${rule} {`)[1]?.split(/\nrule /)[0];
    expect(body).toMatch(new RegExp(`\\b${child} \\{`));
    if (rule === child) expect(source).toMatch(/minsize 0\.[0-9]*[1-9]/);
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
      expect(compiled, JSON.stringify(compiled)).toMatchObject({ ok: true });
      if (!geometry) throw new Error('No geometry uploaded');
      const initial = geometry.positions.slice();
      expect(initial.length).toBeGreaterThan(0);
      expect(initial.length / 12).toBeLessThan(300000);
      for (const data of [geometry.positions, geometry.normals, geometry.colors]) {
        expect(data.every(Number.isFinite)).toBe(true);
      }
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
      for (let i = 0; i < initial.length; i += 4) {
        for (const axis of [0, 1, 2] as const) {
          min[axis] = Math.min(min[axis], initial[i + axis] as number);
          max[axis] = Math.max(max[axis], initial[i + axis] as number);
        }
      }
      for (const [width, height] of [
        [600, 600],
        [960, 540],
      ] as const) {
        view.resize(width, height, 1);
        if (!frame) throw new Error('No rendered frame');
        expect(frame.lights?.length).toBeGreaterThan(0);
        const m = frame.viewProjection;
        for (const x of [min[0], max[0]])
          for (const y of [min[1], max[1]])
            for (const z of [min[2], max[2]]) {
              const w =
                (m[3] as number) * x +
                (m[7] as number) * y +
                (m[11] as number) * z +
                (m[15] as number);
              expect(w).toBeGreaterThan(0);
              for (const axis of [0, 1, 2] as const) {
                const projected =
                  ((m[axis] as number) * x +
                    (m[axis + 4] as number) * y +
                    (m[axis + 8] as number) * z +
                    (m[axis + 12] as number)) /
                  w;
                expect(Math.abs(projected), `${file} axis ${axis}: ${projected}`).toBeLessThan(1);
              }
            }
      }
      view.seek(1);
      view.seek(0);
      expect(geometry.positions).toEqual(initial);
      expect(view.compile(source)).toMatchObject({ ok: true });
      expect(geometry.positions).toEqual(initial);
      signatures.add(createHash('sha256').update(new Uint8Array(initial.buffer)).digest('hex'));
    } finally {
      view.dispose();
    }
  }, 30000);
}

it('[GEO-R032] all ten experimental position buffers differ', () => {
  expect(signatures.size).toBe(10);
});
