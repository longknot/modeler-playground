import { expect, it } from 'vitest';

it('[RND-R102] compiles the bright glass studio sample with finite geometry, lights and material contrast', async () => {
  const { readFileSync } = await import('node:fs');
  const { createModeler } = await import('../../../../modeler-v2/src/index.js');
  const { fakeBackend } = await import('../../../../modeler-v2/test/conformance/api/helpers.js');
  const source = readFileSync(
    new URL('../../../public/samples/pathtracer/trace-glass.mdg', import.meta.url),
    'utf8',
  );
  expect(source).toBe(
    readFileSync(
      new URL('../../../../modeler-v2/test/fixtures/models/glass.mdg', import.meta.url),
      'utf8',
    ),
  );
  const backend = fakeBackend();
  backend.getCapabilities = () => ({
    contractVersion: 1,
    technology: 'webgpu',
    mode: 'path-traced',
    supportedFeatures: [],
    enabledFeatures: [],
    supportedMaterialModels: ['surface-v1'],
  });
  const view = createModeler({ backend });
  try {
    expect(view.compile(source).ok).toBe(true);
    const geometry = backend.state.uploads.at(-1);
    expect(geometry?.positions.every(Number.isFinite)).toBe(true);
    expect(geometry?.materials?.some((m) => m.transmission === 1)).toBe(true);
    expect(
      geometry?.materials?.some((m) => m.transmission === 0 && m.emission.some((v) => v > 0)),
    ).toBe(true);
    expect(backend.state.renders.at(-1)?.lights?.length).toBeGreaterThanOrEqual(2);
    const glass =
      geometry?.primitives?.filter(
        (p) => p.materialId !== undefined && geometry.materials?.[p.materialId]?.transmission === 1,
      ) ?? [];
    expect(glass).toHaveLength(2);
    for (const ball of glass) {
      expect(Math.abs(ball.center[0])).toBeLessThan(2);
      expect(Math.abs(ball.center[2])).toBeLessThan(1);
    }
    const a = glass[0];
    const b = glass[1];
    expect(
      a && b && Math.hypot(...a.center.map((v, i) => v - (b.center[i] ?? 0))) > a.radius + b.radius,
    ).toBe(true);
  } finally {
    view.dispose();
  }
});
