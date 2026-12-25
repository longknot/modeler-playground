import type { Params, Vec3 } from '@modeler';
import { parse } from '@modeler/language';

export const flightChapters = [
  { time: 0, name: 'Takeoff' },
  { time: 192 / 24, name: 'Pond' },
  { time: 300 / 24, name: 'Field oak' },
  { time: 503 / 24, name: 'Landing' },
];
export const studioChapters = [
  { time: 0, name: 'Supercar' },
  { time: 4.5, name: 'Unlock' },
  { time: 7, name: 'Lift' },
  { time: 10, name: 'Robot' },
];
export const paints = [
  { name: 'Vermilion', color: [1, 0, 0], swatch: '#ee4730' },
  { name: 'Cobalt', color: [0.03, 0.39, 1], swatch: '#3888f8' },
  { name: 'Champagne', color: [1, 0.75, 0.43], swatch: '#ecbf87' },
  { name: 'Titanium', color: [0.76, 0.83, 0.88], swatch: '#c8d3df' },
];
export const lights = [
  { name: 'Hangar', intensity: 1, grade: [1, 1, 1] },
  { name: 'Showroom', intensity: 1.55, grade: [1.14, 1.12, 1.09] },
  { name: 'Night', intensity: 0.48, grade: [0.61, 0.78, 1.05] },
];
export function elapsed(start: number, anchor: number, now: number, speed: number, duration: number) {
  const time = start + ((now - anchor) * speed) / 1000;
  return Number.isFinite(time) ? Math.min(duration, Math.max(0, time)) : 0;
}
// Only the interval spanning a camera cut must hold its outgoing frame.
export function frameTime(time: number, cinematic: boolean) {
  if (cinematic)
    for (const { time: cut } of flightChapters.slice(1)) {
      if (time < cut && time > (cut * 24 - 1) / 24) return (cut * 24 - 1) / 24;
    }
  return time;
}

export function readSequence(source: string, focusTrack?: string) {
  const parsed = parse(source);
  if (!parsed.ok) throw Error(parsed.diagnostics.map((d) => d.message).join(' / '));
  const presets = new Map<string, Params>();
  const subject: Vec3[] = [];
  let duration = 0;
  for (const s of parsed.ast.statements) {
    if (s.kind === 'directive' && s.name === 'duration' && s.values[0]?.kind === 'number')
      duration = s.values[0].value;
    if (s.kind === 'preset')
      presets.set(s.name, Object.fromEntries(s.assignments.map((a) => [a.name, a.value.value])));
    // Vingslag's LOOK track is an explicit 24 Hz list of world-space positions.
    // Read it once so the lens follows the authored subject even during the wide shot.
    if (s.kind === 'rule' && s.name === focusTrack) {
      for (const item of s.body.items) {
        if (item.kind !== 'command' || !item.body) throw Error('Expected a sampled subject track');
        const point: [number, number, number] = [0, 0, 0];
        for (const t of item.body.items) {
          if (t.kind !== 'transform' || !['x', 'y', 'z'].includes(t.key) || t.param)
            throw Error('Expected sampled world coordinates');
          point['xyz'.indexOf(t.key)] = t.value;
        }
        subject.push(point);
      }
    }
  }
  if (!(duration > 0)) throw Error('Missing animation duration');
  return {
    duration,
    subject,
    preset(name: string) {
      const settings = presets.get(name);
      if (!settings) throw Error('Unknown camera preset ' + name);
      return settings;
    },
  };
}

export function focusDistance(points: readonly Vec3[], time: number, eye: Vec3) {
  const key = Math.min(points.length - 1, Math.max(0, time * 24));
  const i = Math.floor(key);
  const a = points[i],
    b = points[i + 1] ?? a;
  if (!a || !b) return 1;
  return Math.hypot(...a.map((v, j) => v + (b[j]! - v) * (key - i) - eye[j]!));
}
