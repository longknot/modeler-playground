import type { GeometryBuffers } from '../../modeler-v2/src/geometry/types.js';
import type { RenderFrame } from '../../modeler-v2/src/render/types.js';

type Vec3 = readonly [number, number, number];
export interface PreviewRig { readonly center: Vec3; readonly scale: number }
interface LightingPolicy { authoredLights: boolean; hasEnvironment: boolean; rayTraced: boolean }
const LIGHTS: readonly { offset: Vec3; color: Vec3 }[] = [
  { offset: [2, 3, 2], color: [0.8, 0.8, 0.8] },
  { offset: [-2.5, -1, 1.5], color: [0.4, 0.24, 0.2] },
  { offset: [0, -2, -2.5], color: [0.16, 0.2, 0.36] },
];

/** Initial posed bounds, not an animation's full swept extent. */
export function previewRigBounds(input: GeometryBuffers, bones?: readonly Float32Array[]): PreviewRig {
  return partBounds([input], bones);
}

function partBounds(parts: readonly GeometryBuffers[], bones?: readonly Float32Array[]): PreviewRig {
  const low = [Infinity, Infinity, Infinity];
  const high = [-Infinity, -Infinity, -Infinity];
  const include = (x: number, y: number, z: number) => {
    const values = [x, y, z];
    if (!values.every(Number.isFinite)) return;
    values.forEach((value, a) => { low[a] = Math.min(low[a]!, value); high[a] = Math.max(high[a]!, value); });
  };
  const matrix = (bone: number) => {
    if (bones === undefined) return undefined;
    const pose = bones[bone];
    return pose && pose.some(value => value !== 0) ? pose : null;
  };
  const point = (x: number, y: number, z: number, m: Float32Array | undefined): Vec3 => m
    ? [m[0]! * x + m[4]! * y + m[8]! * z + m[12]!, m[1]! * x + m[5]! * y + m[9]! * z + m[13]!, m[2]! * x + m[6]! * y + m[10]! * z + m[14]!]
    : [x, y, z];
  for (const input of parts) {
    for (let i = 0; i < input.positions.length; i += 4) {
      const pose = matrix(input.bones[i / 4] ?? 0);
      if (pose === null) continue;
      include(...point(input.positions[i]!, input.positions[i + 1]!, input.positions[i + 2]!, pose));
    }
    for (const ball of input.primitives ?? []) {
      const pose = matrix(ball.bone);
      if (pose === null) continue;
      const center = point(...ball.center, pose);
      const extents = [0, 1, 2].map(a => ball.radius * (pose ? Math.hypot(pose[a]!, pose[a + 4]!, pose[a + 8]!) : 1));
      include(center[0] - extents[0]!, center[1] - extents[1]!, center[2] - extents[2]!);
      include(center[0] + extents[0]!, center[1] + extents[1]!, center[2] + extents[2]!);
    }
  }
  if (!Number.isFinite(low[0])) return { center: [0, 0, 0], scale: 1 };
  const center = low.map((value, a) => Math.max(-999000, Math.min(999000, (value + high[a]!) * 0.5))) as [number, number, number];
  const radius = Math.max(...high.map((value, a) => (value - low[a]!) * 0.5));
  return { center, scale: radius === 0 ? 1 : Math.max(0.0001, Math.min(100, radius)) };
}

export function previewLightingFrame(input: RenderFrame, rig: PreviewRig, policy: LightingPolicy): RenderFrame {
  if (policy.authoredLights || policy.hasEnvironment || input.lights?.length) return input;
  return { ...input, lights: LIGHTS.map(({ offset, color }) => {
    const gain = policy.rayTraced ? Math.PI * rig.scale ** 2 * offset.reduce((sum, value) => sum + value ** 2, 0) : 1;
    return {
      position: offset.map((value, a) => rig.center[a]! + rig.scale * value) as [number, number, number],
      color: color.map(value => value * gain) as [number, number, number],
    };
  }) };
}

/** Upload invalidation plus compile rollback; pose/camera redraws reuse the rig. */
export function createPreviewLighting() {
  let pending: readonly GeometryBuffers[] | null = null;
  let initialParts = true;
  let rig: PreviewRig = { center: [0, 0, 0], scale: 1 };
  return {
    beginCompile() { initialParts = true; },
    upload(geometry: GeometryBuffers) { pending = [geometry]; },
    uploadParts(parts: readonly GeometryBuffers[]) {
      if (initialParts) pending = parts;
      initialParts = false;
    },
    frame(input: RenderFrame, policy: LightingPolicy): RenderFrame {
      if (pending) { rig = partBounds(pending, input.bones); pending = null; }
      return previewLightingFrame(input, rig, policy);
    },
    checkpoint() { return { pending, rig, initialParts }; },
    restore(state: { pending: readonly GeometryBuffers[] | null; rig: PreviewRig; initialParts: boolean }) { ({ pending, rig, initialParts } = state); },
  };
}
