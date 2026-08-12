/** Compiles the TS calculation modules with esbuild, then runs the tests. */
import { execSync } from 'node:child_process';

execSync(
  'npx esbuild src/lib/money.ts src/lib/stats.ts --format=esm --outdir=tests/build --log-level=error',
  { stdio: 'inherit' }
);
// stats.ts imports './money' and './types'; rewrite to compiled paths
execSync('sed -i \'s|from "./money"|from "./money.js"|g\' tests/build/stats.js');
await import('./calc.test.mjs');
