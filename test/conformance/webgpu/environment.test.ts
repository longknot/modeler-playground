import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { afterEach, expect, it, vi } from 'vitest';

afterEach(() => vi.unstubAllGlobals());

it.skipIf(process.env.MODELER_RASTER_ENVIRONMENT_BROWSER !== '1')(
  '[RND-R138] WebGPU raster environment demos share host controls and preserve mode transitions',
  async () => {
    const result = await promisify(execFile)(
      process.execPath,
      ['--test', '--test-name-pattern=WebGPU raster environment', 'test/browser.test.mjs'],
      { cwd: new URL('../../../', import.meta.url), timeout: 180000 },
    );
    expect(result.stdout).toContain('# fail 0');
  },
  190000,
);

it.skipIf(process.env.MODELER_RASTER_ENVIRONMENT_BROWSER !== '1')(
  '[RND-R134] [RND-R136] [RND-R137] verifies the three shipped environment demos through the shared GPU probes',
  async () => {
    const result = await promisify(execFile)(
      process.execPath,
      ['scripts/webgpu-environment-demos.mjs'],
      { timeout: 180000 },
    );
    expect(result.stdout).toContain('PASS WebGPU raster environments');
    expect(result.stdout).toContain('3 demos');
  },
  190000,
);
