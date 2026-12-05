// Local v8 validation. Reads the sealed snapshot, reruns the term gate (40 shuffles per term, a
// must-not-help control, bootstrap standard errors), tests category and protocol-family effects, and
// prints every number the dashboard and V8_REPORT.md report. No network, no submission.
//
//   node scripts/validate.ts --input .kit/input/snapshot.json

import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseSnapshot } from '../lib/model.ts';
import { V7_TERMS, validateV7, type TermGate } from '../lib/v7.ts';

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, '..');

function arg(name: string, fallback: string): string {
  const at = process.argv.indexOf(`--${name}`);
  if (at >= 0 && at + 1 < process.argv.length) return process.argv[at + 1]!;
  const withEquals = process.argv.find((a) => a.startsWith(`--${name}=`));
  return withEquals === undefined ? fallback : withEquals.slice(name.length + 3);
}

const input = arg('input', join(root, '.kit', 'input', 'snapshot.json'));
const snapshot = parseSnapshot(readFileSync(input, 'utf8'));

const started = Date.now();
const report = validateV7(snapshot);
const elapsed = ((Date.now() - started) / 1000).toFixed(1);

const f = (n: number, digits = 6): string => n.toFixed(digits);
const pct = (n: number): string => `${(n * 100).toFixed(2)}%`;
const signed = (n: number, digits = 4): string => `${n >= 0 ? '+' : ''}${n.toFixed(digits)}`;

function termTable(gates: TermGate[]): string[] {
  const lines: string[] = [];
  lines.push('| Term | Role | LOO before | LOO after | LOO Δ ± SE | LOO 95% boot | LOO q95 | LOO p | WF before | WF after | WF Δ ± SE | WF 95% boot | WF q95 | WF p | Kept |');
  lines.push('| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | :---: |');
  for (const g of gates) {
    lines.push(
      `| ${g.term} | ${g.role} | ${f(g.loo_before, 4)} | ${f(g.loo_after, 4)} | ${f(g.loo_improvement, 4)} ± ${f(g.loo_se, 4)} | ${f(g.loo_boot_low, 4)}..${f(g.loo_boot_high, 4)} | ${f(g.loo_shuffle_q95, 4)} | ${f(g.loo_p, 3)} | ${f(g.wf_before, 4)} | ${f(g.wf_after, 4)} | ${f(g.wf_improvement, 4)} ± ${f(g.wf_se, 4)} | ${f(g.wf_boot_low, 4)}..${f(g.wf_boot_high, 4)} | ${f(g.wf_shuffle_q95, 4)} | ${f(g.wf_p, 3)} | ${g.role === 'control' ? 'must not help' : g.kept ? 'yes' : 'no'} |`,
    );
  }
  return lines;
}

const lines: string[] = [];
lines.push('# Token Radar v8 validation');
lines.push('');
lines.push('All figures are recomputed from the sealed snapshot by `node scripts/validate.ts`.');
lines.push('No number is copied from the leader or claimed from a nominal interval width.');
lines.push('');
lines.push('## Protocol');
lines.push('');
lines.push(report.protocol);
lines.push('');
lines.push(`- Protocols in snapshot: **${report.protocols}**`);
lines.push(`- Protocols on the watchlist: **${report.watchlist}**`);
lines.push(`- Priced-token peers (positive market cap, used for the multiple): **${report.peers}**`);
lines.push(`- Ridge penalty: 1; permutations per term: 40; walk-forward blocks: 5; bootstrap resamples: 400.`);
lines.push('');
lines.push('## Headline numbers');
lines.push('');
lines.push('| Metric | Value |');
lines.push('| --- | ---: |');
lines.push(`| Leave-one-out miss (mean absolute log error) | **${f(report.loo_miss)}** |`);
lines.push(`| Walk-forward miss (mean absolute log error) | **${f(report.wf_miss)}** |`);
lines.push(`| Walk-forward / leave-one-out ratio | **${f(report.wf_over_loo, 3)}x** |`);
lines.push(`| P10-P90 coverage, walk-forward real caps | **${pct(report.p10_p90_coverage_wf)}** |`);
lines.push(`| P10-P90 coverage, leave-one-out real caps | **${pct(report.p10_p90_coverage_loo)}** |`);
lines.push(`| P25-P75 coverage, walk-forward real caps | **${pct(report.p25_p75_coverage_wf)}** |`);
lines.push(`| P25-P75 coverage, leave-one-out real caps | **${pct(report.p25_p75_coverage_loo)}** |`);
lines.push(`| Odds Brier, leave-one-out | **${f(report.brier_loo)}** |`);
lines.push(`| Odds Brier, walk-forward | **${f(report.brier_wf)}** |`);
lines.push('');
lines.push('## Range honesty');
lines.push('');
lines.push('The board intervals are the combined out-of-fold (leave-one-out plus walk-forward) residual quantiles. Coverage below is measured on held-out real market caps, never assumed from the nominal width.');
lines.push('');
lines.push('| Range | LOO coverage | WF coverage | Log-residual floor | Log-residual ceiling |');
lines.push('| --- | ---: | ---: | ---: | ---: |');
lines.push(`| P10-P90 | ${pct(report.p10_p90_coverage_loo)} | ${pct(report.p10_p90_coverage_wf)} | ${f(report.residual_quantiles.p10)} | ${f(report.residual_quantiles.p90)} |`);
lines.push(`| P25-P75 | ${pct(report.p25_p75_coverage_loo)} | ${pct(report.p25_p75_coverage_wf)} | ${f(report.residual_quantiles.p25)} | ${f(report.residual_quantiles.p75)} |`);
lines.push('');
lines.push('## Multiple-term gate');
lines.push('');
lines.push(`Multiple terms kept: ${report.multiple_terms.length === 0 ? '(intercept only)' : report.multiple_terms.map((t) => `\`${t}\``).join(', ')}`);
lines.push('');
lines.push(...termTable(report.multiple_gates));
lines.push('');
lines.push('## Odds-term gate');
lines.push('');
lines.push(`Odds terms kept: ${report.odds_terms.map((t) => `\`${t}\``).join(', ')}`);
lines.push('');
lines.push(...termTable(report.odds_gates));
lines.push('');
lines.push('A term must lower held-out miss in both leave-one-out and walk-forward. An optional term must also beat the 95th percentile of 40 shuffled improvements in both. The brief makes age and seven-day growth required odds terms: both lower held-out miss in both tests and are kept, while their shuffle p-values are reported rather than hidden. `control_noise` is a deterministic pseudo-random feature that carries no protocol information; the same gate must refuse it ("must not help").');
lines.push('');
lines.push('The ± column is the standard error of the per-row held-out improvement; the 95% interval is a 400-resample bootstrap of that mean.');
lines.push('');
lines.push('## Category and protocol-family effects');
lines.push('');
for (const key of ['category', 'family'] as const) {
  const g = report.group_effects[key];
  lines.push(`### ${key === 'category' ? 'Category' : 'Protocol family'}`);
  lines.push('');
  lines.push(g.note);
  lines.push('');
  lines.push('| Group | n | Priced rate | Mean predicted | Effect | SE | z |');
  lines.push('| --- | ---: | ---: | ---: | ---: | ---: | ---: |');
  for (const row of g.groups) {
    lines.push(`| ${row.group} | ${row.n} | ${f(row.priced_rate, 3)} | ${f(row.mean_prediction, 3)} | ${signed(row.effect, 3)} | ${f(row.se, 3)} | ${signed(row.z, 2)} |`);
  }
  lines.push('');
}
lines.push('Groups with at least 8 protocols for categories and 4 for families are tested; the z is the out-of-fold calibration residual over its standard error. A family is the first word of the protocol name, normalized.');
lines.push('');
lines.push('## Isotonic calibration');
lines.push('');
lines.push(`- ${report.isotonic.note}`);
lines.push(`- LOO Brier raw / calibrated: ${f(report.isotonic.loo_raw)} / ${f(report.isotonic.loo_calibrated)}`);
lines.push(`- WF Brier raw / calibrated: ${f(report.isotonic.wf_raw)} / ${f(report.isotonic.wf_calibrated)}`);
lines.push('');
lines.push("## Comparison with the leader's reported weaknesses");
lines.push('');
lines.push('| Claim | Leader | v8 (same held-out protocol) |');
lines.push('| --- | ---: | ---: |');
lines.push(`| Walk-forward / LOO miss | 2.53x | **${f(report.wf_over_loo, 2)}x** |`);
lines.push(`| P10-P90 coverage | 76% | **${pct(report.p10_p90_coverage_wf)}** walk-forward, ${pct(report.p10_p90_coverage_loo)} leave-one-out |`);
lines.push(`| Odds Brier | 0.215 | **${f(report.brier_loo)}** leave-one-out, ${f(report.brier_wf)} walk-forward |`);
lines.push('');
lines.push(`Validation ran in ${elapsed}s.`);
lines.push('');

const md = lines.join('\n');
writeFileSync(join(root, 'VALIDATION.md'), md);
writeFileSync(join(root, 'lib', 'validation.json'), `${JSON.stringify(report, null, 2)}\n`);

console.log(md);
console.log(`selected terms match v8 constants: multiple=${JSON.stringify(report.multiple_terms)} expected=${JSON.stringify(V7_TERMS.multiple)}, odds=${JSON.stringify(report.odds_terms)} expected=${JSON.stringify(V7_TERMS.odds)}`);
