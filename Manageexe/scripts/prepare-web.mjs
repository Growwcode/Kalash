import { execSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const exeRoot = path.resolve(__dirname, '..');
const repoRoot = path.resolve(exeRoot, '..');
const mgmtDist = path.join(repoRoot, 'management', 'dist');
const targetWeb = path.join(exeRoot, 'web');

console.log('[prepare-web] Building @kalas/management...');
execSync('pnpm --filter @kalas/management build', {
  cwd: repoRoot,
  stdio: 'inherit',
  env: { ...process.env, VITE_API_BASE_URL: '' },
});

if (!fs.existsSync(path.join(mgmtDist, 'index.html'))) {
  throw new Error(`Expected built web files at ${mgmtDist}`);
}

console.log('[prepare-web] Copying management/dist -> Manageexe/web...');
fs.rmSync(targetWeb, { recursive: true, force: true });
fs.cpSync(mgmtDist, targetWeb, { recursive: true });
console.log('[prepare-web] Done.');
