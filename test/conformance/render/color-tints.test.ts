import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';

it('[RND-R092] wrapper uses native raster shaders and unmodified geometry submission', () => {
  const source = readFileSync(new URL('../../../src/main.ts', import.meta.url), 'utf8');
  expect(source).not.toContain('SAMPLE_SHADERS');
  expect(source).not.toContain('SAMPLE_WEBGPU_SHADER');
  expect(source).not.toContain('tracerPreviewGeometry');
  expect(source).toContain('ready.upload(buffers)');
});
