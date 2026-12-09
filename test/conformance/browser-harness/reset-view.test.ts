import { expect, it } from 'vitest';
import {
  createDefaultCamera,
  orbitCamera,
  panCamera,
  zoomCamera,
} from '../../../../modeler-v2/src/camera/index.js';
import { cameraNeedsReset } from '../../../src/reset-view.js';

it('[CAM-R041] treats default, no-op and inverse interaction residue as neutral', () => {
  const camera = createDefaultCamera();
  expect(cameraNeedsReset(camera)).toBe(false);
  expect(cameraNeedsReset(orbitCamera(camera, 0, 0))).toBe(false);
  expect(
    cameraNeedsReset({ ...camera, rotation: [0, 0, 0, -1], yaw: 1, pitch: 2, pan: [0, 0, 0] }),
  ).toBe(false);
  expect(cameraNeedsReset({ ...camera, yaw: Math.PI * 2, pitch: -Math.PI * 4 })).toBe(false);
  expect(cameraNeedsReset(zoomCamera(zoomCamera(camera, 0.1), -0.1))).toBe(false);
  expect(cameraNeedsReset(orbitCamera(orbitCamera(camera, 0.1, 0), -0.1, 0))).toBe(false);
});

it('[CAM-R041] detects orbit, pan and zoom using effective host state', () => {
  const camera = createDefaultCamera();
  expect(cameraNeedsReset(orbitCamera(camera, 0.1, 0.2))).toBe(true);
  expect(cameraNeedsReset(panCamera(camera, null, 0.1, 0.2, 1))).toBe(true);
  expect(cameraNeedsReset(zoomCamera(camera, 0.1))).toBe(true);
  expect(
    cameraNeedsReset({ ...camera, rotation: [0, 0.1, 0, Math.sqrt(0.99)], yaw: 0, pitch: 0 }),
  ).toBe(true);
});
