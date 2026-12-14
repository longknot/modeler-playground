import { spawn } from 'node:child_process';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'vite';

process.chdir(fileURLToPath(new URL('../', import.meta.url)));
const outDir = await mkdtemp(join(tmpdir(), 'modeler-browser-fixtures-'));
try {
  await build({
    configFile: fileURLToPath(new URL('../vite.browser-tests.config.ts', import.meta.url)),
    build: { outDir },
  });
  process.exitCode = await new Promise((resolve, reject) => {
    const child = spawn(process.execPath, ['--test', '--test-reporter=tap', ...process.argv.slice(2), 'test/browser.test.mjs'], {
      stdio: 'inherit', env: { ...process.env, MODELER_BROWSER_TEST_DIST: outDir },
    });
    const forward = (signal) => child.kill(signal);
    const interrupt = () => forward('SIGINT');
    const terminate = () => forward('SIGTERM');
    process.on('SIGINT', interrupt);
    process.on('SIGTERM', terminate);
    child.once('error', reject);
    child.once('exit', (code) => {
      process.off('SIGINT', interrupt);
      process.off('SIGTERM', terminate);
      resolve(code ?? 1);
    });
  });
} finally {
  await rm(outDir, { recursive: true, force: true });
}
