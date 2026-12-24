import { runStage1TestSuite } from './stage1Suite.ts';

const report = runStage1TestSuite();

console.log(
  `\nOptimal Quadrature Laboratory — Full Verification Suite (${report.durationMs.toFixed(1)} ms)`,
);
console.log('='.repeat(78));

for (const c of report.cases) {
  const mark = c.passed ? 'PASS' : 'FAIL';
  console.log(`[${mark}] [${c.group}] ${c.name} — ${c.detail}`);
}

console.log('='.repeat(78));
console.log(`Summary: ${report.passed}/${report.total} passed, ${report.failed} failed\n`);

if (report.failed > 0) {
  process.exit(1);
}
