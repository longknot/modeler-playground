import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { expect, it } from 'vitest';
import type { GeometryBuffers } from '../../../../modeler-v2/src/geometry/index.js';
import type { RenderFrame } from '../../../../modeler-v2/src/render/types.js';
import {
  createPreviewLighting,
  previewLightingFrame,
  previewRigBounds,
} from '../../../src/preview-lighting.js';
import { tracerPreviewFrame } from '../../../src/tracer-adapter.js';

const identity = Float32Array.from([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]);

const frame: RenderFrame = { viewProjection: identity, cameraPosition: [0, 0, 5] };

const policy = { authoredLights: false, hasEnvironment: false, rayTraced: false };

function mesh(points: number[]): GeometryBuffers {
  const count = points.length / 4;
  return {
    positions: Float32Array.from(points),
    normals: new Float32Array(count * 3),
    colors: new Float32Array(count * 4),
    weights: new Float32Array(count * 4),
    bones: new Uint16Array(count),
  };
}

const geometry = mesh([-1, -1, -1, 1, 1, 1, 1, 1]);

it('[RND-R156] injects only for absent lighting/environment and preserves explicit empty declarations', () => {
  const rig = previewRigBounds(geometry);
  expect(previewLightingFrame(frame, rig, policy).lights).toHaveLength(3);
  for (const flags of [
    { authoredLights: true },
    { hasEnvironment: true },
    { authoredLights: true, hasEnvironment: true },
  ]) {
    expect(previewLightingFrame(frame, rig, { ...policy, ...flags })).toBe(frame);
  }
  const authored = {
    ...frame,
    lights: [{ position: [1, 2, 3] as const, color: [0, 0, 0] as const }],
  };
  expect(previewLightingFrame(authored, rig, policy)).toBe(authored);
  expect(frame.lights).toBeUndefined();
});

it('[RND-R157] fits translated scaled geometry and analytic balls in first-frame affine bones', () => {
  expect(previewRigBounds(geometry)).toEqual({ center: [0, 0, 0], scale: 1 });
  const transform = identity.slice();
  transform[0] = 2;
  transform[5] = 3;
  transform[10] = 4;
  transform[12] = 10;
  transform[13] = 20;
  transform[14] = 30;
  expect(previewRigBounds(geometry, [transform])).toEqual({ center: [10, 20, 30], scale: 4 });
  const balls: GeometryBuffers = {
    ...mesh([0, 0, 0, 1]),
    primitives: [
      {
        kind: 'ball',
        center: [0, 0, 0],
        radius: 2,
        color: [1, 1, 1, 0],
        weight: [0, 0, 0, 0],
        bone: 0,
        firstTriangle: 0,
        triangleCount: 1,
      },
    ],
  };
  expect(previewRigBounds(balls, [transform])).toEqual({ center: [10, 20, 30], scale: 8 });
  for (const scale of [0.001, 100]) {
    const translated = mesh(
      Array.from(geometry.positions, (v, i) => (i % 4 === 3 ? v : v * scale + 7)),
    );
    const rig = previewRigBounds(translated);
    expect(rig.center).toEqual([7, 7, 7]);
    expect(rig.scale).toBeCloseTo(scale, 5);
  }
});

it('[RND-R157] uses finite deterministic defaults and bounded scales for empty/pointlike/extreme data', () => {
  expect(previewRigBounds(mesh([]))).toEqual({ center: [0, 0, 0], scale: 1 });
  expect(previewRigBounds(mesh([2, 3, 4, 1]))).toEqual({ center: [2, 3, 4], scale: 1 });
  expect(previewRigBounds(mesh([Number.NaN, 0, 0, 1]))).toEqual({ center: [0, 0, 0], scale: 1 });
  expect(previewRigBounds(mesh([1e20, -1e20, 1e20, 1]))).toEqual({
    center: [999000, -999000, 999000],
    scale: 1,
  });
  expect(previewRigBounds(geometry, [new Float32Array(16)])).toEqual({
    center: [0, 0, 0],
    scale: 1,
  });
  const mixed = mesh([0, 0, 0, 1, 100, 100, 100, 1]);
  mixed.bones[0] = 1;
  expect(previewRigBounds(mixed, [identity])).toEqual({ center: [100, 100, 100], scale: 1 });
  for (const scale of [1e-8, 1e30]) {
    const rig = previewRigBounds(mesh([-scale, -scale, -scale, 1, scale, scale, scale, 1]));
    expect(rig.scale).toBe(Math.max(0.0001, Math.min(100, scale)));
    expect(
      previewLightingFrame(frame, rig, { ...policy, rayTraced: true }).lights?.every((light) =>
        [...light.color, ...light.position].every(
          (value) => Number.isFinite(value) && Math.abs(value) <= 1e6,
        ),
      ),
    ).toBe(true);
  }
});

it('[RND-R157] [RND-R159] caches the first posed upload through camera/bone changes and refreshes on upload', () => {
  const host = createPreviewLighting();
  const pose = identity.slice();
  pose[12] = 10;
  host.upload(geometry);
  const first = host.frame({ ...frame, bones: [pose] }, policy);
  pose[12] = 20;
  expect(
    host.frame({ ...frame, cameraPosition: [50, 20, 10], bones: [pose] }, policy).lights,
  ).toEqual(first.lights);
  const accepted = host.checkpoint();
  host.upload(mesh([500, 500, 500, 1]));
  host.frame(frame, policy);
  host.restore(accepted);
  expect(host.frame(frame, policy).lights).toEqual(first.lights);
  host.upload(geometry);
  const next = host.frame({ ...frame, bones: [pose] }, policy);
  expect(next.lights?.[0]?.position[0]).toBe((first.lights?.[0]?.position[0] ?? 0) + 10);
  expect(Array.from(geometry.positions)).toEqual([-1, -1, -1, 1, 1, 1, 1, 1]);
});

it('[RND-R158] shares positions/colors and calibrates ray power once at the bounds center', () => {
  for (const scale of [0.01, 1, 100]) {
    const rig = { center: [10, 20, 30] as const, scale };
    const raster = previewLightingFrame(frame, rig, policy);
    const ray = previewLightingFrame(frame, rig, { ...policy, rayTraced: true });
    expect(raster.lights?.[0]?.position).toEqual([10 + scale * 2, 20 + scale * 3, 30 + scale * 2]);
    expect(raster.lights?.[0]?.color).toEqual([0.8, 0.8, 0.8]);
    raster.lights?.forEach((light, i) => {
      expect(ray.lights?.[i]?.position).toEqual(light.position);
      const d2 = light.position.reduce((sum, p, a) => sum + (p - (rig.center[a] ?? 0)) ** 2, 0);
      light.color.forEach((value, a) =>
        expect((ray.lights?.[i]?.color[a] ?? 0) / (Math.PI * d2)).toBeCloseTo(value, 9),
      );
    });
    expect(previewLightingFrame(ray, rig, { ...policy, rayTraced: true })).toBe(ray);
  }
});

it('[RND-R158] leaves authored ray conversion and its physical opt-out separate from fallback construction', () => {
  const authored: RenderFrame = {
    ...frame,
    lights: [{ position: [0, 0, -400], color: [1, 1, 1] }],
  };
  expect(tracerPreviewFrame(frame, false)).toBe(frame);
  const converted = tracerPreviewFrame(authored, true, { legacy: true });
  expect(converted.lights?.[0]?.color[0]).toBeCloseTo(Math.PI * 160000, 6);
  expect(tracerPreviewFrame(authored, true, { legacy: true, physical: true })).toBe(authored);
  expect(authored.lights?.[0]?.color).toEqual([1, 1, 1]);
});

it.skipIf(process.env.MODELER_PREVIEW_LIGHTING_BROWSER !== '1')(
  '[RND-R156] [RND-R157] [RND-R158] [RND-R159] native shared preview lighting across backend and source transitions',
  async () => {
    const result = await promisify(execFile)(
      process.execPath,
      ['scripts/test-browser.mjs', '--test-name-pattern=shared preview lighting'],
      { cwd: new URL('../../../', import.meta.url), timeout: 240000 },
    );
    expect(result.stdout).toContain('# fail 0');
    expect(result.stdout).toContain('# skipped 0');
  },
  250000,
);

it('[RND-R180] [RND-R157] uses every initial part and skips rigid scans on mixed ticks', () => {
  const lighting = createPreviewLighting();
  const rigid = mesh([-4, 0, 0, 1]);
  lighting.beginCompile();
  lighting.uploadParts([rigid, mesh([4, 0, 0, 1])]);
  const first = lighting.frame(frame, policy);
  expect(first.lights?.[0]?.position).toEqual([8, 12, 8]);
  const changed = mesh([10, 0, 0, 1]);
  Object.defineProperty(rigid, 'positions', {get() { throw Error('unexpected mesh scan'); }});
  lighting.uploadParts([rigid, changed]);
  expect(lighting.frame(frame, policy)).toEqual(first);
  lighting.beginCompile();
  lighting.uploadParts([changed]);
  expect(lighting.frame(frame, policy).lights?.[0]?.position).toEqual([12, 3, 2]);
});
