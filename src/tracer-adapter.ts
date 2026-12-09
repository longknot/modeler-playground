import type { GeometryBuffers } from '../../modeler-v2/src/geometry/types.js';
import type { RenderFrame } from '../../modeler-v2/src/render/types.js';

/** Inverse-square powers approximate the raster studio irradiance around origin. */
export function tracerPreviewFrame(
  input: RenderFrame,
  _authoredLights: boolean,
  options: {
    legacy?: boolean;
    center?: readonly [number, number, number];
    physical?: boolean;
  } = {},
): RenderFrame {
  if (options.physical) return input;
  if (options.legacy && input.lights?.length) {
    const center = options.center ?? [0, 0, 0];
    return {
      ...input,
      lights: input.lights.map((light) => {
        const distanceSquared = light.position.reduce(
          (sum, v, a) => sum + (v - (center[a] ?? 0)) ** 2,
          0,
        );
        const requested = Math.PI * distanceSquared;
        const gain = Math.min(requested, 1e6 / Math.max(1, ...light.color.map(Math.abs)));
        return { ...light, color: light.color.map((v) => v * gain) as [number, number, number] };
      }),
    };
  }
  return input;
}

export function tracerSceneLighting(input: GeometryBuffers): {
  legacy: boolean;
  center: readonly [number, number, number];
} {
  const low = [Number.POSITIVE_INFINITY, Number.POSITIVE_INFINITY, Number.POSITIVE_INFINITY];
  const high = [Number.NEGATIVE_INFINITY, Number.NEGATIVE_INFINITY, Number.NEGATIVE_INFINITY];
  for (let i = 0; i < input.positions.length; i += 4)
    for (let a = 0; a < 3; a++) {
      const v = input.positions[i + a] ?? 0;
      low[a] = Math.min(low[a] ?? Number.POSITIVE_INFINITY, v);
      high[a] = Math.max(high[a] ?? Number.NEGATIVE_INFINITY, v);
    }
  const center = [0, 1, 2].map((a) =>
    Number.isFinite(low[a]) ? ((low[a] ?? 0) + (high[a] ?? 0)) * 0.5 : 0,
  ) as [number, number, number];
  return { legacy: !(input.materialIds?.some((id) => id !== 0xffffffff) ?? false), center };
}
