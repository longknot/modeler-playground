import type { Obstacle } from './movement';
import { clamp } from './movement';

export function createHud(obstacles: readonly Obstacle[]) {
  const map = document.querySelector<HTMLCanvasElement>('#map')!.getContext('2d')!;
  const compass = document.querySelector<HTMLCanvasElement>('#bearing')!.getContext('2d')!;
  const where = document.querySelector<HTMLElement>('#where')!;
  const rad = Math.PI / 180;
  return (pose: Readonly<Record<string, number>>) => {
    const x = pose.X ?? 0;
    const z = pose.Z ?? 0;
    const heading = 180 - (pose.Heading ?? 0);
    const label =
      z < -4.9 && x > -2 ? 'Observatory' : z > 4.9 && x < 1.88 ? 'Docking bay' : x < 0 ? 'Transit' : 'Promenade';
    where.textContent = '07  /  ' + label;
    map.setTransform(3, 0, 0, 3, 165, 222);
    map.clearRect(-55, -74, 110, 148);
    map.fillStyle = '#beeeff0b';
    map.fillRect(-42, -63, 84, 126);
    map.strokeStyle = '#b8ebfe9f';
    map.lineWidth = 1.2;
    map.strokeRect(-42, -63, 84, 126);
    map.lineWidth = 0.6;
    map.strokeStyle = '#b8ebfe21';
    map.beginPath();
    for (let i = -21; i <= 21; i += 21) {
      map.moveTo(i, -63);
      map.lineTo(i, 63);
    }
    for (let i = -42; i <= 42; i += 21) {
      map.moveTo(-42, i);
      map.lineTo(42, i);
    }
    map.stroke();
    map.fillStyle = '#79adc5a0';
    for (const [a, b, c, d] of obstacles) map.fillRect(a * 7, b * 7, (c - a) * 7, (d - b) * 7);
    map.fillStyle = '#021627';
    map.fillRect(-11, -31, 22, 62);
    map.fillStyle = '#9ac1d1';
    map.textAlign = 'center';
    map.font = 'bold 10px monospace';
    map.fillText('07', 0, 4);
    map.save();
    map.translate(x * 7, z * 7);
    map.rotate(heading * rad);
    const cone = map.createLinearGradient(0, 0, 0, -24);
    cone.addColorStop(0, '#ffb4578a');
    cone.addColorStop(1, '#ffb45700');
    map.fillStyle = cone;
    map.beginPath();
    map.moveTo(0, 0);
    map.lineTo(-19, -24);
    map.lineTo(19, -24);
    map.fill();
    map.beginPath();
    map.moveTo(0, -7);
    map.lineTo(5, 5);
    map.lineTo(0, 3);
    map.lineTo(-5, 5);
    map.closePath();
    map.fillStyle = '#ffb456';
    map.strokeStyle = '#352715';
    map.lineWidth = 2;
    map.stroke();
    map.fill();
    map.restore();
    compass.setTransform(2, 0, 0, 2, 360, 0);
    compass.clearRect(-180, 0, 360, 52);
    compass.textAlign = 'center';
    for (let a = Math.floor((heading - 60) / 5) * 5; a < heading + 60; a += 5) {
      const u = (a - heading) * 3,
        idx = ((a % 360) + 360) % 360;
      compass.globalAlpha = clamp((178 - Math.abs(u)) / 44, 0, 1);
      compass.fillStyle = '#d3eeff';
      compass.fillRect(u, 11, 1, idx % 15 ? 4 : 9);
      if (idx % 45 === 0) {
        compass.font = 'bold 12px monospace';
        compass.fillText(['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'][idx / 45] ?? '', u, 35);
      }
    }
    compass.globalAlpha = 1;
    compass.fillStyle = '#ffb451';
    compass.beginPath();
    compass.moveTo(-5, 0);
    compass.lineTo(0, 8);
    compass.lineTo(5, 0);
    compass.fill();
  };
}
