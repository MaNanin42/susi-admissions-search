import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const args = process.argv.slice(2);
let build = false;
let manifest;
for (let index = 0; index < args.length; index += 1) {
  const arg = args[index];
  if (arg === '--build') build = true;
  else if (arg === '--data-manifest' && args[index + 1]) manifest = path.resolve(args[++index]);
  else throw new Error(`Unknown or incomplete argument: ${arg}`);
}

const steps = [
  ['nationwide region and record integrity', 'modules/admission-2028/scripts/verify-nationwide.cjs'],
  ['main build', 'scripts/build.mjs', build ? '--write' : '--check'],
  ['2028 explorer and courses build', 'modules/admission-2028/scripts/build.mjs', ...(build ? [] : ['--check'])],
  ['contracts build', 'modules/contracts-2028/build.mjs', ...(build ? [] : ['--check'])],
  ['2028 regression checks', 'modules/admission-2028/scripts/verify.cjs', ...(build ? [] : ['--read-only'])],
  ['2028 loading and lossless data checks', 'modules/admission-2028/scripts/verify-loader.cjs'],
  ['unconfirmed reason boundaries', 'modules/admission-2028/scripts/verify-research.cjs'],
  ['release coverage and comparison evidence', 'scripts/check-release.mjs', ...(build ? ['--write'] : [])],
  ['source update monitor checks', 'scripts/check-source-updates.test.mjs'],
  ['contract regression checks', 'modules/contracts-2028/verify.cjs'],
  ['grade and converted-score boundaries', 'scripts/verify-cutoff-metrics.cjs'],
  ['release size boundary tests', 'scripts/check-file-sizes.test.mjs'],
  ['release file sizes', 'scripts/check-file-sizes.mjs'],
  ['public artifact validation', 'scripts/validate-public.mjs'],
  ['workspace integration', 'scripts/verify-workspace.cjs', ...(manifest ? ['--data-manifest', manifest] : [])],
];

for (const [label, script, ...scriptArgs] of steps) {
  console.log(`\n[CHECK] ${label}`);
  const result = spawnSync(process.execPath, [path.join(root, script), ...scriptArgs], {
    cwd: root,
    stdio: 'inherit',
    shell: false,
  });
  if (result.error) throw result.error;
  if (result.status !== 0) {
    console.error(`[FAIL] ${label}${result.signal ? ` (${result.signal})` : ''}`);
    process.exit(result.status || 1);
  }
}
console.log(`\n[PASS] all ${steps.length} validation stages (${build ? 'rebuilt artifacts' : 'read-only'})`);
