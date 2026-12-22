import { spawnSync } from 'node:child_process';
import electron from 'electron';
const env = { ...process.env };
delete env.ELECTRON_RUN_AS_NODE;
function run(file, ...args) {
  const child = spawnSync(file, args, { stdio: 'inherit', env });
  if (child.error) throw child.error;
  if (child.status !== 0) process.exit(child.status ?? 1);
}
run(process.execPath, 'node_modules/vite/bin/vite.js', 'build', '--logLevel', 'error');
run(process.execPath, 'scripts/package.js');
run(electron, 'desktop/launch.cjs');
