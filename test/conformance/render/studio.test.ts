import { expect, it } from 'vitest';
import { studioRaster, casterBuffers, packPose } from '../../../src/studio';

it('[RND-R200] scopes automatic selection to trusted gallery studios', () => {
  expect(studioRaster(true, false, true, 'webgpu')).toBe('webgl2');
  expect(studioRaster(true, true, false, 'webgl2')).toBe('webgpu');
  expect(studioRaster(true, false, false, 'webgl2')).toBe('webgl2');
  expect(studioRaster(false, false, true, 'webgpu')).toBe('webgpu');
  expect(studioRaster(false, true, false, 'webgl2')).toBe('webgl2');
});

it('[RND-R201] excludes the static stage and samples moving triangles at the current pose', () => {
  const positions = Float32Array.from({ length: 24 }, (_, i) => i);
  const bones = new Uint16Array([0, 0, 0, 1, 1, 1]);
  const casters = casterBuffers({ positions, bones });
  expect(casters.ids).toEqual(bones.slice(3));
  expect(casters.points).toEqual(positions.slice(12));
  expect(casterBuffers({ positions, bones: new Uint16Array(6) }).ids.length).toBe(0);
  const matrix = new Float32Array(16);
  const packed = new Float32Array(32);
  for (const height of [0, 2, 0]) {
    matrix[13] = height;
    packPose(packed, [new Float32Array(16), matrix]);
    expect(packed[29]).toBe(height);
  }
});
