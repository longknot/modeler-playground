import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { expect, it } from 'vitest';
import { previewPixels } from '../../../src/preview-resolution.js';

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
      ['--test', '--test-name-pattern=canvas-sized ray tracing', 'test/browser.test.mjs'],
      { cwd: new URL('../../../', import.meta.url), timeout: 180000 },
    );
    expect(result.stdout).toContain('pass 1');
  },
  190000,
);
