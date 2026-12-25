import type { Vec3 } from '@modeler';

export type Obstacle = readonly [number, number, number, number];
export const clamp = (n: number, a: number, b: number) => Math.max(a, Math.min(b, n));
export function walkDeck(obstacles: readonly Obstacle[]) {
  function clear(x: number, z: number) {
    if (Math.abs(x) > 5.27 || Math.abs(z) > 8.29) return false;
    return obstacles.every(([x0, z0, x1, z1]) => {
      const dx = x - clamp(x, x0, x1);
      const dz = z - clamp(z, z0, z1);
      return dx * dx + dz * dz >= 0.25 * 0.25;
    });
  }
  return ([x, y, z]: Vec3, [nextX, , nextZ]: Vec3): Vec3 => {
    // Resolve each axis separately so that diagonal motion slides along walls.
    if (clear(nextX, z)) x = nextX;
    if (clear(x, nextZ)) z = nextZ;
    return [x, y, z];
  };
}
