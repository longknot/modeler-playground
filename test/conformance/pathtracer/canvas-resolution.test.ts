import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { expect, it } from 'vitest';
import { previewPixels, previewSize } from '../../../src/preview-resolution.js';

it('[RND-R088] fills both viewport axes and contains explicitly square previews', () => {
  expect(previewSize('canvas', 760, 420, 2)).toEqual({
    cssWidth: 760, cssHeight: 420, width: 760, height: 420,
  });
  expect(previewSize('native', 420, 760, 2)).toEqual({
    cssWidth: 420, cssHeight: 760, width: 840, height: 1520,
  });
  expect(previewSize('native', 501.5, 345.25, 1.25)).toEqual({
    cssWidth: 501.5, cssHeight: 345.25, width: 627, height: 432,
  });
  expect(previewSize('384', 760, 420, 2)).toEqual({
    cssWidth: 420, cssHeight: 420, width: 384, height: 384,
  });
  expect(previewSize('native', 0, 0, 2)).toMatchObject({ width: 1, height: 1 });
});

it('[RND-R088] canvas sizing distinguishes CSS and native pixels while preserving fixed sizes', () => {
  expect(previewPixels('384', 537, 2)).toBe(384);
  expect(previewPixels('canvas', 537, 2)).toBe(537);
  expect(previewPixels('native', 537, 2)).toBe(1074);
  expect(previewPixels('native', 537, 1.25)).toBe(671);
  expect(previewPixels('canvas', 0.1, 1)).toBe(1);
  for (const value of ['bad', '0', '-1', 'Infinity'])
    expect(() => previewPixels(value, 500, 1)).toThrow();
});

it.skipIf(process.env.MODELER_CANVAS_BROWSER !== '1')(
  '[RND-R088] native wrapper canvas-sized tracing and capture',
  async () => {
    const result = await promisify(execFile)(
      process.execPath,
      ['scripts/test-browser.mjs', '--test-name-pattern=canvas-sized ray tracing'],
      { cwd: new URL('../../../', import.meta.url), timeout: 180000 },
    );
    expect(result.stdout).toContain('pass 1');
  },
  190000,
);
