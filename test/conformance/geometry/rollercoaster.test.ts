import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { createMulberry32 } from '../../../../modeler-v2/src/api/rng.js';
import { DEFAULT_FOV, cameraPoseFrame } from '../../../../modeler-v2/src/camera/math.js';
import { evaluate } from '../../../../modeler-v2/src/evaluator/index.js';
import { buildGeometry } from '../../../../modeler-v2/src/geometry/index.js';
import { createModeler } from '../../../../modeler-v2/src/index.js';
import { lowerProgram, parse } from '../../../../modeler-v2/src/language/index.js';
import { rotateVector } from '../../../../modeler-v2/src/math/quaternions.js';

const read = (name: string) =>
  readFileSync(new URL(`../../../public/samples/${name}.mdg`, import.meta.url), 'utf8');

function scene(s: string) {
  const p = parse(s);
  if (!p.ok) throw Error(JSON.stringify(p.diagnostics));
  const d = lowerProgram(p.ast, s);
  if (!d.ok) throw Error(JSON.stringify(d.diagnostics));
  return d.document.scene;
}

function run(s: string, t = 0) {
  const r = evaluate(scene(s), { seed: 0, t, rng: createMulberry32() });
  if (!r.ok) throw Error(JSON.stringify(r.diagnostics));
  return r.stream;
}

const parts = [
  'STRAIGHT',
  'LEFT',
  'RIGHT',
  'UP',
  'DOWN',
  'LEFT_UP',
  'RIGHT_UP',
  'LEFT_DOWN',
  'RIGHT_DOWN',
  'BANK_LEFT',
  'BANK_RIGHT',
];

it('[RND-R096] each reusable piece has sixteen twin-rail segments and four rectangular ties', () => {
  const s = read('rollercoaster');
  for (const part of parts) {
    const stream = run(s.replace('startshape SCENE', `startshape ${part}`));
    const segments = stream.commands.flatMap((c) => (c.kind === 'segment' ? [c] : []));
    expect(segments.filter((c) => c.profile === 'RAILS')).toHaveLength(16);
    expect(segments.filter((c) => c.profile === 'TIE')).toHaveLength(4);
    expect(stream.lineProfiles?.RAILS?.contours?.map((c) => c.points.length)).toEqual([12, 12]);
    expect(stream.lineProfiles?.TIE?.points).toHaveLength(4);
    const g = buildGeometry(stream);
    expect(g.ok).toBe(true);
    if (g.ok) expect(g.buffers.positions.length / 12).toBe(816);
    const last = segments.filter((c) => c.profile === 'RAILS').at(-1);
    if (!last) throw Error('Missing rail');
    const forward = rotateVector(last.to.orientation, [0, 0, 1]);
    const a = Math.PI / 8;
    if (part === 'LEFT') expect(forward[0]).toBeCloseTo(-Math.sin(a), 8);
    if (part === 'RIGHT') expect(forward[0]).toBeCloseTo(Math.sin(a), 8);
    if (part === 'UP') expect(forward[1]).toBeCloseTo(Math.sin(a), 8);
    if (part === 'DOWN') expect(forward[1]).toBeCloseTo(-Math.sin(a), 8);
    if (part === 'BANK_LEFT' || part === 'BANK_RIGHT')
      expect(rotateVector(last.to.orientation, [0, 1, 0])[0]).toBeCloseTo(
        (part === 'BANK_LEFT' ? 1 : -1) * Math.sin(a),
        8,
      );
  }
});

it('[RND-R096] full course is continuous and both views share all rule bodies', () => {
  const observer = read('rollercoaster');
  const pov = read('rollercoaster-pov');
  expect(JSON.stringify(scene(observer).rules, (k, v) => (k === 'source' ? undefined : v))).toBe(
    JSON.stringify(scene(pov).rules, (k, v) => (k === 'source' ? undefined : v)),
  );
  const stream = run(observer);
  const rails = stream.commands.flatMap((c) =>
    c.kind === 'segment' && c.profile === 'RAILS' ? [c] : [],
  );
  const ties = stream.commands.filter((c) => c.kind === 'segment' && c.profile === 'TIE');
  expect(rails.length / 16).toBe(48);
  expect(ties.length).toBe(rails.length / 4);
  rails
    .slice(1)
    .forEach((c, i) =>
      c.from.orientation.forEach((v, j) =>
        expect(v).toBeCloseTo(rails[i]?.to.orientation[j] ?? Number.NaN, 8),
      ),
    );
  const tieSegments = stream.commands.flatMap((c) =>
    c.kind === 'segment' && c.profile === 'TIE' ? [c] : [],
  );
  tieSegments.forEach((bar, i) => {
    const pose = rails[i * 4 + 3]?.to;
    if (!pose) throw Error('Missing tie station');
    const offset = rotateVector(pose.orientation, [0, -0.16, 0]);
    bar.from.position.forEach((v, j) =>
      expect((v + (bar.to.position[j] ?? 0)) / 2).toBeCloseTo(
        (pose.position[j] ?? 0) + (offset[j] ?? 0),
        8,
      ),
    );
  });
  rails
    .slice(1)
    .forEach((c, i) =>
      c.from.position.forEach((x, j) =>
        expect(x).toBeCloseTo(rails[i]?.to.position[j] ?? Number.NaN, 8),
      ),
    );
});

it('[RND-R097] POV follows the captured rail endpoint poses with local eye offset', () => {
  const s = read('rollercoaster-pov');
  const first = run(s);
  const rails = first.commands.flatMap((c) =>
    c.kind === 'segment' && c.profile === 'RAILS' ? [c] : [],
  );
  for (const i of [1, 16, 180, 400, rails.length]) {
    const stream = run(s, i / 24);
    const pose = rails[i - 1]?.to;
    expect(pose).toBeDefined();
    if (!pose) continue;
    const q = pose.orientation;
    const [x, y, z] = [0, 0.8, -0.4];
    const uv = [q[1] * z - q[2] * y, q[2] * x - q[0] * z, q[0] * y - q[1] * x];
    const uuv = [
      q[1] * (uv[2] ?? 0) - q[2] * (uv[1] ?? 0),
      q[2] * (uv[0] ?? 0) - q[0] * (uv[2] ?? 0),
      q[0] * (uv[1] ?? 0) - q[1] * (uv[0] ?? 0),
    ];
    [x, y, z].forEach((v, j) =>
      expect(stream.camera?.position[j]).toBeCloseTo(
        (pose.position[j] ?? 0) + v + 2 * (q[3] * (uv[j] ?? 0) + (uuv[j] ?? 0)),
        7,
      ),
    );
  }
  expect(first.commands.some((c) => c.kind === 'segment' && c.profile === 'CAR')).toBe(false);
  expect(
    run(read('rollercoaster')).commands.some((c) => c.kind === 'segment' && c.profile === 'CAR'),
  ).toBe(true);
});

it('[RND-R098] both views build finite geometry and [RND-R097] seek repeats camera and mesh', () => {
  for (const name of ['rollercoaster', 'rollercoaster-pov']) {
    const s = read(name);
    const stream = run(s);
    const g = buildGeometry(stream);
    if (name === 'rollercoaster' && stream.camera) {
      const m = cameraPoseFrame(stream.camera, DEFAULT_FOV, 1, 0.01, 20000).viewProjection;
      for (const c of stream.commands)
        if (c.kind === 'segment' && c.profile === 'RAILS')
          for (const p of [c.from.position, c.to.position]) {
            const w = (m[3] ?? 0) * p[0] + (m[7] ?? 0) * p[1] + (m[11] ?? 0) * p[2] + (m[15] ?? 0);
            for (const j of [0, 1])
              expect(
                Math.abs(
                  ((m[j] ?? 0) * p[0] +
                    (m[4 + j] ?? 0) * p[1] +
                    (m[8 + j] ?? 0) * p[2] +
                    (m[12 + j] ?? 0)) /
                    w,
                ),
              ).toBeLessThan(0.95);
          }
    }
    expect(g.ok).toBe(true);
    if (g.ok) {
      expect(g.buffers.positions.length).toBeGreaterThan(10000);
      expect(g.buffers.positions.every(Number.isFinite)).toBe(true);
      expect(g.buffers.normals.every(Number.isFinite)).toBe(true);
    }
    let positions = new Float32Array();
    let eye: readonly number[] | undefined;
    const view = createModeler({
      backend: {
        resize() {},
        upload(g) {
          positions = g.positions.slice();
        },
        render(f) {
          eye = f.cameraPosition?.slice();
        },
        isAvailable() {
          return true;
        },
        capturePixels: async () => new Uint8Array(),
        dispose() {},
      },
    });
    expect(view.compile(s).ok).toBe(true);
    const a = positions.slice();
    const e = eye?.slice();
    view.seek(10);
    if (name === 'rollercoaster') expect(positions.slice(-120)).not.toEqual(a.slice(-120));
    if (name.endsWith('pov')) expect(eye).not.toEqual(e);
    view.seek(0);
    expect(positions).toEqual(a);
    expect(eye).toEqual(e);
    view.dispose();
  }
}, 30000);
