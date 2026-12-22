import { spawnSync } from 'node:child_process';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import electron from 'electron';

const profile = mkdtempSync(join(tmpdir(), 'moderator-test-'));
const env = { ...process.env, MODERATOR_TEST_PROFILE: profile };
delete env.ELECTRON_RUN_AS_NODE;
for (const args of [[], ['--check-restart']]) {
  const result = spawnSync(electron, ['tests/window.cjs', ...args], { stdio: 'inherit', env });
  if (result.error) throw result.error;
  if (result.status !== 0) process.exit(result.status ?? 1);
}
