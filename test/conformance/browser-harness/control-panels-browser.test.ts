import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { expect, it } from 'vitest';

it.skipIf(process.env.MODELER_CONTROL_PANELS_BROWSER !== '1')(
  '[RND-R132] [RND-R133] control panel disclosures preserve fonts, rendering and responsive space',
  async () => {
    const result = await promisify(execFile)(
      process.execPath,
      [
        '--test',
        '--test-name-pattern=control panel disclosures|ray tracing startup defaults',
        'test/browser.test.mjs',
      ],
      { cwd: new URL('../../../', import.meta.url), timeout: 180000 },
    );
    expect(result.stdout).toContain('# fail 0');
  },
  190000,
);
