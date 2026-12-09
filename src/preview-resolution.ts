/** Resolve the square preview backing size without changing its CSS dimensions. */
export function previewPixels(mode: string, side: number, dpr: number): number {
  const pixels = mode === 'canvas' ? side : mode === 'native' ? side * dpr : Number(mode);
  if (!Number.isFinite(pixels) || pixels <= 0) throw Error('Invalid preview resolution');
  return Math.max(1, Math.round(pixels));
}
