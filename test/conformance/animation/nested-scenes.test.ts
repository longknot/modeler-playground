import { readFileSync, readdirSync } from 'node:fs';
import { expect, it } from 'vitest';
import type { FrameProgram } from '../../../../modeler-v2/src/animation/program.js';
import { samplePrograms } from '../../../../modeler-v2/src/animation/program.js';
import { sampleTrack, trackVaries } from '../../../../modeler-v2/src/animation/tracks.js';
import { createMulberry32 } from '../../../../modeler-v2/src/api/rng.js';
import { evaluateForAnimation } from '../../../../modeler-v2/src/evaluator/index.js';
import { createModeler } from '../../../../modeler-v2/src/index.js';
import {
  expectReference,
  posed,
  reference,
  scene,
} from '../../../../modeler-v2/test/conformance/animation/retained-helpers.js';
import { fakeBackend } from '../../../../modeler-v2/test/conformance/api/helpers.js';

const files = [
  '01-mechanical-centipede',
  '02-kinetic-canopy',
  '03-clockwork-aviary',
  '04-aurora-humanoid',
];

const counts = [86, 64, 80, 80];

const root = new URL('../../../', import.meta.url);

const folder = new URL('public/samples/bones/', root);

const source = (name: string) => readFileSync(new URL(`${name}.mdg`, folder), 'utf8');

it('[ANIM-R042] [RND-R124] publishes four distinct nested animations and documents their hierarchies', () => {
  expect(
    readdirSync(folder)
      .filter((n) => files.some((file) => n === `${file}.mdg`))
      .sort(),
  ).toEqual(files.map((n) => `${n}.mdg`));
  expect(new Set(files.map(source)).size).toBe(4);
  const catalog = readFileSync(new URL('src/sample-library.ts', root), 'utf8');
  const readme = readFileSync(new URL('README.md', folder), 'utf8');
  for (const name of files) {
    expect(catalog).toContain(`'bones/${name}.mdg'`);
    expect(readme).toContain(`${name}.mdg`);
  }
});

for (const name of files) {
  it(`[ANIM-R042] [ANIM-R043] [RND-R124] ${name} retains deep joints, matches reference and closes its loop`, () => {
    const text = source(name);
    const definition = scene(text);
    const recorded = evaluateForAnimation(definition, { seed: 0, t: 0, rng: createMulberry32() });
    if (!recorded.result.ok) throw Error(JSON.stringify(recorded.result.diagnostics));
    const depths = new Map<FrameProgram, number>();
    const depth = (node: FrameProgram): number => {
      const cached = depths.get(node);
      if (cached !== undefined) return cached;
      if (node.kind === 'track') {
        expect(trackVaries(node.track)).toBe(true);
        const first = node.track.frames[0];
        if (!first) throw Error('empty joint track');
        for (const key of node.track.frames) {
          expect(key.scale).toBe(first.scale);
          expect(key.color).toEqual(first.color);
          expect(key.weight).toEqual(first.weight);
        }
      }
      const d = node.kind === 'constant' ? 0 : depth(node.input) + (node.kind === 'track' ? 1 : 0);
      depths.set(node, d);
      return d;
    };
    let maxDepth = 0;
    for (const command of recorded.result.stream.commands) {
      if (command.kind === 'segment') continue;
      const program = recorded.recording.frames.get(command.frame);
      if (program) maxDepth = Math.max(maxDepth, depth(program));
    }
    expect(maxDepth).toBeGreaterThanOrEqual(5);
    const base = fakeBackend();
    const backend = {
      ...base,
      getCapabilities: () => ({
        contractVersion: 1 as const,
        technology: 'custom' as const,
        mode: 'custom' as const,
        supportedFeatures: [],
        enabledFeatures: [],
        maxBones: 65536,
      }),
    };
    const view = createModeler({ backend });
    try {
      expect(view.compile(text)).toMatchObject({ ok: true, diagnostics: [] });
      const mesh = base.state.uploads[0];
      const initial = base.state.renders.at(-1);
      if (!mesh || !initial) throw Error('missing mesh/pose');
      const count = new Set([...mesh.bones].filter((n) => n !== 0)).size;
      expect(count).toBe(counts[files.indexOf(name)]);
      expect(count).toBeGreaterThanOrEqual(64);
      expect(count).toBeLessThanOrEqual(256);
      expect(mesh.positions.length / 12).toBeLessThan(15000);
      for (const a of [mesh.positions, mesh.normals, mesh.colors, mesh.weights])
        expect(a.every(Number.isFinite)).toBe(true);
      const first = view.exportSTL();
      let changed: ReturnType<typeof view.exportSTL> | undefined;
      for (const time of [1.35, 3.2, 1.35]) {
        view.seek(time);
        const frame = base.state.renders.at(-1);
        if (!frame) throw Error('missing frame');
        expectReference(posed(mesh, frame), reference(text, time));
        const stl = view.exportSTL();
        expect(stl).not.toEqual(first);
        if (time === 1.35) {
          if (changed) expect(stl).toEqual(changed);
          else changed = stl;
        }
      }
      for (const time of [0, 8, 0]) {
        view.seek(time);
        expect(view.exportSTL()).toEqual(first);
        expect(base.state.renders.at(-1)?.bones).toEqual(initial.bones);
      }
      for (const time of [0, 1.35, ...(name === '04-aurora-humanoid' ? [2] : []), 3.2, 6]) {
        view.seek(time);
        const frame = base.state.renders.at(-1);
        if (!frame) throw Error('missing pose');
        const points = posed(mesh, frame).positions;
        for (const [w, h] of [
          [800, 800],
          [1200, 700],
        ]) {
          view.resize(w ?? 800, h ?? 800, 1);
          const projection = base.state.renders.at(-1)?.viewProjection;
          if (!projection) throw Error('missing projection');
          let peak = 0;
          for (let i = 0; i < points.length; i += 4) {
            const p = [points[i] ?? 0, points[i + 1] ?? 0, points[i + 2] ?? 0, 1];
            const clip = (axis: number) =>
              p.reduce((sum, v, c) => sum + v * (projection[axis + c * 4] ?? 0), 0);
            const denominator = clip(3);
            if (denominator <= 0) throw Error('model behind camera');
            if (Math.abs(clip(2) / denominator) >= 1)
              throw Error('model outside depth clip planes');
            peak = Math.max(peak, ...[0, 1].map((a) => Math.abs(clip(a) / denominator)));
          }
          expect(peak, `${name} framing ${time}/${w}x${h}`).toBeLessThan(0.99);
        }
      }
      expect(base.state.uploads).toHaveLength(1);
    } finally {
      view.dispose();
    }
  });
}

// Track occurrences are executable joints, independent of rule text formatting.
function skeleton(text: string) {
  const recorded = evaluateForAnimation(scene(text), { seed: 0, t: 0, rng: createMulberry32() });
  if (!recorded.result.ok) throw Error(JSON.stringify(recorded.result.diagnostics));
  const joints = new Set<Extract<FrameProgram, { kind: 'track' }>>();
  const visited = new Set<FrameProgram>();
  for (const command of recorded.result.stream.commands) {
    if (command.kind === 'segment') continue;
    let node = recorded.recording.frames.get(command.frame);
    while (node && !visited.has(node)) {
      visited.add(node);
      if (node.kind === 'track') joints.add(node);
      node = node.kind === 'constant' ? undefined : node.input;
    }
  }
  const parent = (joint: FrameProgram) => {
    let node = joint.kind === 'constant' ? undefined : joint.input;
    while (node && node.kind !== 'constant' && node.kind !== 'track') node = node.input;
    return node?.kind === 'track' ? node : undefined;
  };
  const children = (joint: FrameProgram) =>
    [...joints].filter((candidate) => parent(candidate) === joint);
  return { joints, parent, children };
}

it('[ANIM-R042] [ANIM-R043] humanoid executes ten articulated digits, toe joints and a real wave', () => {
  const text = source('04-aurora-humanoid');
  const full = skeleton(text);
  const signature = (joint: Extract<FrameProgram, { kind: 'track' }>) =>
    JSON.stringify(joint.track);
  const component = (name: string) => {
    const part = skeleton(text.replace('startshape SCENE', `startshape ${name}`));
    const root = [...part.joints].find((joint) => !part.parent(joint));
    if (!root) throw Error(`missing ${name} root`);
    return [...full.joints].filter((joint) => signature(joint) === signature(root));
  };
  const palms = component('PALM');
  expect(palms).toHaveLength(2);
  for (const palm of palms) {
    const digits = full.children(palm);
    expect(digits).toHaveLength(5);
    for (const digit of digits) {
      const middle = full.children(digit);
      expect(middle).toHaveLength(1);
      const tip = full.children(middle[0] ?? digit);
      expect(tip).toHaveLength(1);
      expect(full.children(tip[0] ?? digit)).toHaveLength(0);
      for (const joint of [digit, ...middle, ...tip])
        expect(sampleTrack(joint.track, 3.2)?.orientation).not.toEqual(
          sampleTrack(joint.track, 0)?.orientation,
        );
    }
  }
  const feet = component('FOOT');
  expect(feet).toHaveLength(2);
  for (const foot of feet) {
    const toes = full.children(foot);
    expect(toes).toHaveLength(3);
    for (const toe of toes)
      expect(sampleTrack(toe.track, 3.2)?.orientation).not.toEqual(
        sampleTrack(toe.track, 0)?.orientation,
      );
  }
  for (const name of ['HEAD', 'CHEST']) {
    const joints = component(name);
    expect(joints).toHaveLength(1);
    for (const joint of joints)
      expect(sampleTrack(joint.track, 3.2)?.orientation).not.toEqual(
        sampleTrack(joint.track, 0)?.orientation,
      );
  }
  const shoulder = component('SHOULDER_R')[0];
  if (!shoulder) throw Error('missing right shoulder');
  const descendants = (joint: FrameProgram): FrameProgram[] => [
    joint,
    ...full.children(joint).flatMap(descendants),
  ];
  const palm = palms.find((joint) => descendants(shoulder).includes(joint));
  if (!palm) throw Error('right arm has no hand');
  const start = samplePrograms([palm], 0)[0];
  const raised = samplePrograms([palm, shoulder], 2);
  expect(raised[0]?.position[2]).toBeGreaterThan((start?.position[2] ?? 0) + 0.4);
  expect(raised[0]?.position[2]).toBeGreaterThan(
    raised[1]?.position[2] ?? Number.POSITIVE_INFINITY,
  );
});
