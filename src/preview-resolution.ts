/** Resolve one axis of the preview backing buffer. */
export function previewPixels(mode: string, extent: number, dpr: number): number {
  const automatic = mode === 'canvas' || mode === 'native';
  const pixels = automatic ? extent * (mode === 'native' ? dpr : 1) : Number(mode);
  if (automatic && extent === 0) return 1;
  if (!Number.isFinite(pixels) || pixels <= 0) throw Error('Invalid preview resolution');
  return Math.max(1, Math.round(pixels));
}

export function previewSize(mode: string, width: number, height: number, dpr: number) {
  const fixed = mode !== 'canvas' && mode !== 'native';
  const cssWidth = fixed ? Math.min(width, height) : width;
  const cssHeight = fixed ? cssWidth : height;
  return {
    cssWidth,
    cssHeight,
    width: previewPixels(mode, cssWidth, dpr),
    height: previewPixels(mode, cssHeight, dpr),
  };
}
