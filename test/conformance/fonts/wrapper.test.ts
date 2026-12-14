import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { expect, it } from 'vitest';

it.skipIf(process.env.MODELER_FONT_BROWSER !== '1')(
  '[RND-R086] local font picker native integration',
  async () => {
    const result = await promisify(execFile)(
      process.execPath,
      ['scripts/test-browser.mjs', '--test-name-pattern=local font picker'],
      { cwd: new URL('../../../', import.meta.url), timeout: 90000 },
    );
    expect(result.stdout).toContain('pass 1');
  },
  100000,
);

it.skipIf(process.env.MODELER_FONT_BROWSER !== '1')(
  '[RND-R087] bundled Open Sans native integration',
  async () => {
    const result = await promisify(execFile)(
      process.execPath,
      ['scripts/test-browser.mjs', '--test-name-pattern=bundled font selection'],
      { cwd: new URL('../../../', import.meta.url), timeout: 120000 },
    );
    expect(result.stdout).toContain('pass 1');
  },
  130000,
);
