import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { expect, it } from 'vitest';

it.skipIf(process.env.MODELER_TINT_BROWSER !== '1')(
  '[RND-R092] wrapper renders native H/L across all three backends',
  async () => {
    const result = await promisify(execFile)(
      process.execPath,
      ['--test', '--test-name-pattern=native color tints sample', 'test/browser.test.mjs'],
      { cwd: new URL('../../../', import.meta.url), timeout: 180000 },
    );
    expect(result.stdout).toContain('pass 1');
  },
  190000,
);
