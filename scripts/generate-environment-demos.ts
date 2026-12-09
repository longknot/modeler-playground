import { mkdir, writeFile } from 'node:fs/promises';

// Original analytic calibration panoramas. No external images or random inputs.
const width = 128;
const height = 64;
const folder = new URL('../public/samples/environments/', import.meta.url);
const wrap = (angle: number) => Math.atan2(Math.sin(angle), Math.cos(angle));
const gaussian = (value: number, center: number, spread: number) =>
  Math.exp(-(((value - center) / spread) ** 2));

function radiance(kind: 'studio' | 'daylight', longitude: number, theta: number): number[] {
  const y = Math.cos(theta);
  if (kind === 'studio') {
    const warm = gaussian(wrap(longitude + 2.25), 0, 0.28) * gaussian(theta, 0.95, 0.5);
    const cool = gaussian(wrap(longitude + 0.35), 0, 0.32) * gaussian(theta, 0.9, 0.55);
    const ceiling = gaussian(theta, 0, 0.45);
    const red = gaussian(wrap(longitude - 0.7), 0, 0.4) * gaussian(theta, 1.4, 0.65);
    const blue = gaussian(wrap(longitude - 2.5), 0, 0.5) * gaussian(theta, 1.3, 0.7);
    return [
      0.055 + warm * 9 + cool * 3 + ceiling * 2 + red * 1.4 + blue * 0.05,
      0.07 + warm * 6.5 + cool * 5 + ceiling * 2 + red * 0.15 + blue * 0.35,
      0.105 + warm * 3.5 + cool * 9 + ceiling * 2 + red * 0.05 + blue * 1.8,
    ];
  }
  const sine = Math.sin(theta);
  const direction = [sine * Math.cos(longitude), y, sine * Math.sin(longitude)];
  const sunDirection = [-0.7, 0.55, -0.45];
  const length = Math.hypot(...sunDirection);
  const dot = direction.reduce(
    (sum, value, axis) => sum + (value * (sunDirection[axis] as number)) / length,
    0,
  );
  const sun = Math.exp((dot - 1) / 0.045);
  const horizon = gaussian(y, 0, 0.2);
  const sky = Math.sqrt(Math.max(0, y));
  return y >= 0
    ? [
        0.3 + sky * 0.25 + horizon * 0.3 + sun * 9,
        0.45 + sky * 0.45 + horizon * 0.2 + sun * 6.5,
        0.7 + sky * 0.9 + horizon * 0.1 + sun * 3,
      ]
    : [0.13 + horizon * 0.15, 0.105 + horizon * 0.15, 0.08 + horizon * 0.17];
}

await mkdir(folder, { recursive: true });
for (const kind of ['studio', 'daylight'] as const) {
  const header = new TextEncoder().encode(
    `#?RADIANCE\n# Original modeler-v2 ${kind} environment\nFORMAT=32-bit_rle_rgbe\n\n-Y ${height} +X ${width}\n`,
  );
  const bytes = new Uint8Array(header.length + width * height * 4);
  bytes.set(header);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const rgb = radiance(
        kind,
        ((x + 0.5) / width - 0.5) * Math.PI * 2,
        ((y + 0.5) / height) * Math.PI,
      );
      const exponent = Math.floor(Math.log2(Math.max(...rgb))) + 1;
      const scale = 2 ** (8 - exponent);
      const offset = header.length + (y * width + x) * 4;
      for (let channel = 0; channel < 3; channel++)
        bytes[offset + channel] = Math.min(255, Math.floor((rgb[channel] as number) * scale));
      bytes[offset + 3] = exponent + 128;
    }
  }
  await writeFile(new URL(`${kind}.hdr`, folder), bytes);
  process.stdout.write(`Generated ${kind}.hdr (${width}x${height}, ${bytes.length} bytes)\n`);
}
