import { parseMesh, type MeshData, type MeshFormat } from '../../modeler-v2/src/meshes/index.js';
export function meshPreview(bytes: Uint8Array, format: MeshFormat): HTMLElement {
  const parsed = parseMesh(bytes, format);
  if (!parsed.ok) throw Error(`${parsed.diagnostics[0].code}: ${parsed.diagnostics[0].message}`);
  const mesh = parsed.mesh;
  const bounds = meshBounds(mesh),
    center = bounds.min.map((value, i) => (value + (bounds.max[i] ?? 0)) / 2);
  const project = (vertex: number): readonly [number, number] => {
    const x = (mesh.positions[vertex * 3] ?? 0) - (center[0] ?? 0),
      y = (mesh.positions[vertex * 3 + 1] ?? 0) - (center[1] ?? 0),
      z = (mesh.positions[vertex * 3 + 2] ?? 0) - (center[2] ?? 0);
    return [0.7071067812 * (x - y), 0.4082482905 * (x + y) - 0.8164965809 * z];
  };
  let minX = Infinity,
    minY = Infinity,
    maxX = -Infinity,
    maxY = -Infinity;
  for (let vertex = 0; vertex < mesh.positions.length / 3; vertex++) {
    const [x, y] = project(vertex);
    minX = Math.min(minX, x);
    maxX = Math.max(maxX, x);
    minY = Math.min(minY, y);
    maxY = Math.max(maxY, y);
  }
  const canvas = document.createElement('canvas');
  canvas.width = 224;
  canvas.height = 160;
  canvas.setAttribute('role', 'img');
  canvas.setAttribute('aria-label', 'Mesh wireframe preview');
  const context = canvas.getContext('2d');
  if (!context) throw Error('Mesh preview unavailable');
  context.fillStyle = '#111821';
  context.fillRect(0, 0, 224, 160);
  context.strokeStyle = '#7dcafa';
  context.lineWidth = 0.8;
  const scale = Math.min(208 / (maxX - minX || 1), 144 / (maxY - minY || 1));
  const point = (vertex: number) => {
    const [x, y] = project(vertex);
    return [112 + (x - (minX + maxX) / 2) * scale, 80 + (y - (minY + maxY) / 2) * scale] as const;
  };
  const triangles = mesh.positions.length / 9,
    stride = Math.max(1, Math.ceil(triangles / 5000));
  context.beginPath();
  for (let t = 0; t < triangles; t += stride) {
    for (let c = 0; c < 3; c++) {
      const [x, y] = point(t * 3 + c);
      if (c === 0) context.moveTo(x, y);
      else context.lineTo(x, y);
    }
    context.closePath();
  }
  context.stroke();
  const dimensions = bounds.min
    .map((min, i) => Number(((bounds.max[i] ?? 0) - min).toPrecision(5)))
    .join(' × ');
  const metadata = document.createElement('p');
  metadata.textContent = `${format.toUpperCase()} · ${triangles} triangles · ${dimensions} source units · ${mesh.uvs ? 'UVs supplied' : 'No UVs'} · ${bytes.length} bytes${stride > 1 ? ' · sampled preview' : ''}`;
  const container = document.createElement('div');
  container.append(canvas, metadata);
  return container;
}
function meshBounds(mesh: MeshData) {
  const min = [Infinity, Infinity, Infinity],
    max = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < mesh.positions.length; i++) {
    const axis = i % 3,
      value = mesh.positions[i] ?? 0;
    min[axis] = Math.min(min[axis] ?? Infinity, value);
    max[axis] = Math.max(max[axis] ?? -Infinity, value);
  }
  return { min, max };
}
