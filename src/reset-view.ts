import { createDefaultCamera, type CameraView } from '../../modeler-v2/src/camera/index.js';
const reset = createDefaultCamera();
const epsilon = 1e-10;
const close = (value: number, expected: number) =>
  Number.isFinite(value) && Math.abs(value - expected) <= epsilon * Math.max(1, Math.abs(expected));
const neutralAngle = (angle: number) =>
  Number.isFinite(angle) && Math.abs(Math.atan2(Math.sin(angle), Math.cos(angle))) <= epsilon;
/** Host camera only: authored camera playback is deliberately outside this state. */
export function cameraNeedsReset(camera: CameraView): boolean {
  const rotation = camera.rotation;
  const neutralRotation = rotation
    ? rotation.slice(0, 3).every((value) => close(value, 0)) && close(Math.abs(rotation[3]), 1)
    : neutralAngle(camera.yaw) && neutralAngle(camera.pitch);
  return (
    !neutralRotation ||
    !close(camera.distance, reset.distance) ||
    !close(camera.fov, reset.fov) ||
    !close(camera.near, reset.near) ||
    !close(camera.far, reset.far) ||
    camera.target.some((value, i) => !close(value, reset.target[i] ?? 0)) ||
    (camera.pan?.some((value) => !close(value, 0)) ?? false)
  );
}
