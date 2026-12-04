/** CLI: npm run eval — runs all 10 evaluation tests and writes eval-results.json. */
import fs from 'fs';
import path from 'path';
import { config } from '../config';
import { migrate } from '../db';
import { runAllEvals, runEvalCase } from '../eval/cases';
import { registerPrompts } from '../prompts';

(async () => {
  migrate();
  registerPrompts();
  const only = process.argv.slice(2).map(Number).filter(Boolean);
  if (only.length) {
    // npm run eval -- 2 7   -> run just those cases (no report file written)
    for (const id of only) {
      const r = await runEvalCase(id);
      console.log(`${r.passed ? 'PASS' : 'FAIL'}  #${r.id} ${r.name}`);
      for (const c of r.checks) console.log(`      ${c.pass ? '✓' : '✗'} ${c.label}${c.detail ? ` — ${c.detail}` : ''}`);
      if (r.error) console.log(`      ERROR: ${r.error}`);
    }
    process.exit(0);
  }
  const report = await runAllEvals();
  for (const r of report.results) {
    console.log(`${r.passed ? 'PASS' : 'FAIL'}  #${r.id} ${r.name}  (${(r.duration_ms / 1000).toFixed(1)}s, ₹${r.cost_inr})`);
    for (const c of r.checks) console.log(`      ${c.pass ? '✓' : '✗'} ${c.label}${c.detail ? ` — ${c.detail}` : ''}`);
    if (r.error) console.log(`      ERROR: ${r.error}`);
  }
  console.log(`\n${report.passed}/${report.total} passed · total AI cost ₹${report.cost_inr}`);
  const out = path.join(config.rootDir, 'docs', 'eval-results.json');
  fs.mkdirSync(path.dirname(out), { recursive: true });
  fs.writeFileSync(out, JSON.stringify(report, null, 2));
  console.log(`Saved ${out}`);
  process.exit(report.passed === report.total ? 0 : 1);
})();
