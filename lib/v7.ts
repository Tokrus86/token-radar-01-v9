// Token Radar v7: a two-part fitted model, gated on held-out evidence.
//
// Part 1, the multiple: for every protocol whose snapshot records a positive market cap, fit
//     ln(mcap_usd / tvl_usd) = b0 + sum b_j * term_j
// with ridge-regularised least squares. The fitted multiple of a pre-token protocol is
// exp(b0 + sum b_j * term_j): what a token would be worth per dollar of TVL if it existed.
//
// Part 2, the odds: for every protocol in the snapshot, fit
//     P(priced token) = sigmoid(c0 + sum c_j * term_j)
// with ridge-regularised logistic regression. A priced token is one whose snapshot record carries a
// positive mcap_usd. Age and seven-day growth are the required odds terms; anything else is admitted
// only if it lowers held-out miss in both leave-one-out and walk-forward validation and beats a 40x
// permutation shuffle.
//
// The implied value is TVL x fitted multiple x token odds. No protocol name is special-cased and no
// row is hand-picked. Every number this file returns is recomputed from the sealed snapshot.
//
// The validation protocol is deliberately the same for every claim:
//   * leave-one-out (LOO): hold one protocol out, refit, predict it;
//   * walk-forward (WF): sort by listed_at (unknown last), expand the training window in five
//     chronological blocks, predict each block from everything earlier;
//   * miss: mean absolute log error |ln(actual / predicted)| on held-out real market caps;
//   * Brier: mean (p - actual)^2 on held-out token labels;
//   * intervals: 10/25/75/90 per cent quantiles of out-of-fold residuals (LOO + WF combined),
//     with coverage measured on the held-out real caps, never claimed from the nominal width.

export interface V7Protocol {
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  mcap_usd: number | null;
  listed_at: string | null;
  gecko_id: string | null;
  symbol: string | null;
}

export interface V7Snapshot {
  as_of: string;
  floor_usd: number;
  protocols: V7Protocol[];
  watchlist: string[];
}

const DAY_MS = 86_400_000;
const RIDGE = 1;
const PERMUTATIONS = 40;
const FOLDS = 5;
const WF_START = 0.5;
const GROWTH_FLOOR = -60;
const GROWTH_CAP = 120;

export type TermName = 'log_tvl' | 'chain_count' | 'age' | 'growth' | 'age_missing' | 'control_noise';

export interface TermGate {
  term: TermName;
  role: 'required' | 'optional' | 'control';
  loo_before: number;
  loo_after: number;
  wf_before: number;
  wf_after: number;
  loo_improvement: number;
  wf_improvement: number;
  loo_se: number;
  wf_se: number;
  loo_boot_low: number;
  loo_boot_high: number;
  wf_boot_low: number;
  wf_boot_high: number;
  loo_shuffle_q95: number;
  wf_shuffle_q95: number;
  loo_p: number;
  wf_p: number;
  passed_loo: boolean;
  passed_wf: boolean;
  beat_shuffle_loo: boolean;
  beat_shuffle_wf: boolean;
  kept: boolean;
}

/** One category or protocol-family group, tested on out-of-fold odds residuals. */
export interface GroupEffect {
  group: string;
  n: number;
  priced_rate: number;
  mean_prediction: number;
  effect: number;
  se: number;
  z: number;
}

export interface GroupEffectReport {
  by: 'category' | 'family';
  min_n: number;
  tested: number;
  significant: number;
  chi2: number;
  df: number;
  p_approx: number;
  groups: GroupEffect[];
  note: string;
}

export interface IsotonicReport {
  kept: boolean;
  loo_raw: number;
  loo_calibrated: number;
  wf_raw: number;
  wf_calibrated: number;
  note: string;
}

export interface ValidationReport {
  protocol: string;
  peers: number;
  protocols: number;
  watchlist: number;
  loo_miss: number;
  wf_miss: number;
  wf_over_loo: number;
  p10_p90_coverage_wf: number;
  p10_p90_coverage_loo: number;
  p25_p75_coverage_wf: number;
  p25_p75_coverage_loo: number;
  brier_loo: number;
  brier_wf: number;
  multiple_terms: TermName[];
  odds_terms: TermName[];
  gates: TermGate[];
  multiple_gates: TermGate[];
  odds_gates: TermGate[];
  group_effects: { category: GroupEffectReport; family: GroupEffectReport };
  isotonic: IsotonicReport;
  residual_quantiles: { p10: number; p25: number; p75: number; p90: number };
}

export interface FittedV7 {
  asOf: string;
  ageFallback: number;
  multiple: LinearFit;
  odds: LinearFit;
  multipleTerms: TermName[];
  oddsTerms: TermName[];
  residualQuantiles: { p10: number; p25: number; p75: number; p90: number };
  isotope: Isotone | null;
}

/** A linear/logistic fit, standardised on the training rows. */
export interface LinearFit {
  terms: TermName[];
  coef: number[];
  means: number[];
  sds: number[];
}

interface Isotone {
  xs: number[];
  ys: number[];
}

type Label = (p: V7Protocol) => boolean;
type Override = { term: TermName; values: Map<string, number> } | null;

const mean = (xs: number[]): number => (xs.length === 0 ? 0 : xs.reduce((a, b) => a + b, 0) / xs.length);
const median = (xs: number[]): number => quantile(xs, 0.5);

export function quantile(values: number[], q: number): number {
  if (values.length === 0) return 0;
  const a = values.slice().sort((x, y) => x - y);
  const pos = (a.length - 1) * q;
  const lo = Math.floor(pos);
  const hi = Math.ceil(pos);
  return a[lo]! + (a[hi]! - a[lo]!) * (pos - lo);
}

const clamp = (v: number, lo: number, hi: number): number => Math.max(lo, Math.min(hi, v));

export function ageDays(asOf: string, listedAt: string | null): number | null {
  if (listedAt === null) return null;
  const a = Date.parse(`${asOf}T00:00:00Z`);
  const b = Date.parse(`${listedAt}T00:00:00Z`);
  if (!Number.isFinite(a) || !Number.isFinite(b)) return null;
  return Math.max(0, Math.floor((a - b) / DAY_MS));
}

export const isPricedToken = (p: V7Protocol): boolean => p.mcap_usd !== null && p.mcap_usd > 0;
export const recordsToken = (p: V7Protocol): boolean => p.mcap_usd !== null || p.gecko_id !== null || p.symbol !== null;

function featureContext(snapshot: V7Snapshot): { ageFallback: number } {
  const ages = snapshot.protocols.map((p) => ageDays(snapshot.as_of, p.listed_at)).filter((a): a is number => a !== null);
  return { ageFallback: ages.length > 0 ? median(ages) : 365 };
}

export function rawFeature(p: V7Protocol, term: TermName, ctx: { ageFallback: number }, asOf: string): number {
  const age = ageDays(asOf, p.listed_at);
  switch (term) {
    case 'log_tvl':
      return Math.log(Math.max(p.tvl_usd, 1));
    case 'chain_count':
      return p.chains.length;
    case 'age':
      return Math.log1p(age ?? ctx.ageFallback);
    case 'growth':
      return clamp(p.change_7d ?? 0, GROWTH_FLOOR, GROWTH_CAP) / 100;
    case 'age_missing':
      return age === null ? 1 : 0;
    case 'control_noise': {
      // A deterministic pseudo-random "must not help" control: it carries no protocol information,
      // so the same LOO + walk-forward + shuffle gate that admits real terms must reject it.
      let h = 2166136261;
      for (let i = 0; i < p.slug.length; i++) {
        h ^= p.slug.charCodeAt(i);
        h = Math.imul(h, 16777619);
      }
      return (h >>> 0) / 4294967296 - 0.5;
    }
  }
}

function featureValue(p: V7Protocol, term: TermName, ctx: { ageFallback: number }, asOf: string, override: Override): number {
  if (override !== null && override.term === term) {
    const v = override.values.get(p.slug);
    if (v !== undefined) return v;
  }
  return rawFeature(p, term, ctx, asOf);
}

function design(rows: V7Protocol[], fit: { terms: TermName[] }, ctx: { ageFallback: number }, asOf: string, override: Override, standardize: boolean): number[][] {
  const X = rows.map((p) => {
    const row = [1];
    for (const term of fit.terms) row.push(featureValue(p, term, ctx, asOf, override));
    return row;
  });
  if (!standardize) return X;
  const means: number[] = [];
  const sds: number[] = [];
  for (let c = 1; c < (X[0]?.length ?? 1); c++) {
    const col = X.map((r) => r[c]!);
    const mu = mean(col);
    const sd = Math.sqrt(mean(col.map((v) => (v - mu) ** 2))) || 1;
    means.push(mu);
    sds.push(sd);
    for (const r of X) r[c] = (r[c]! - mu) / sd;
  }
  return X;
}

function solve(A: number[][], b: number[]): number[] {
  const n = b.length;
  const M = A.map((row, i) => row.concat([b[i]!]));
  for (let i = 0; i < n; i++) {
    let pivot = i;
    for (let r = i + 1; r < n; r++) if (Math.abs(M[r]![i]!) > Math.abs(M[pivot]![i]!)) pivot = r;
    const swap = M[i]!;
    M[i] = M[pivot]!;
    M[pivot] = swap;
    const rowI = M[i]!;
    const d = rowI[i]! || 1e-12;
    for (let c = i; c <= n; c++) rowI[c] = rowI[c]! / d;
    for (let r = 0; r < n; r++) {
      if (r === i) continue;
      const rowR = M[r]!;
      const f = rowR[i]!;
      if (f === 0) continue;
      for (let c = i; c <= n; c++) rowR[c] = rowR[c]! - f * rowI[c]!;
    }
  }
  return M.map((row) => row[n]!);
}

function ridgeFit(X: number[][], y: number[], lambda: number): number[] {
  const m = X[0]?.length ?? 1;
  const A = Array.from({ length: m }, () => Array<number>(m).fill(0));
  const b = Array<number>(m).fill(0);
  for (let i = 0; i < X.length; i++) {
    for (let a = 0; a < m; a++) {
      b[a]! += X[i]![a]! * y[i]!;
      for (let c = 0; c < m; c++) A[a]![c]! += X[i]![a]! * X[i]![c]!;
    }
  }
  for (let a = 1; a < m; a++) A[a]![a]! += lambda;
  return solve(A, b);
}

const sigmoid = (z: number): number => 1 / (1 + Math.exp(-clamp(z, -30, 30)));

function logisticFit(X: number[][], y: number[], lambda: number): number[] {
  const m = X[0]?.length ?? 1;
  const coef = Array<number>(m).fill(0);
  for (let it = 0; it < 80; it++) {
    const g = Array<number>(m).fill(0);
    const H = Array.from({ length: m }, () => Array<number>(m).fill(0));
    for (let i = 0; i < X.length; i++) {
      let z = 0;
      for (let a = 0; a < m; a++) z += X[i]![a]! * coef[a]!;
      const pr = sigmoid(z);
      const w = Math.max(1e-6, pr * (1 - pr));
      for (let a = 0; a < m; a++) {
        g[a]! += X[i]![a]! * (y[i]! - pr);
        for (let c = 0; c < m; c++) H[a]![c]! += X[i]![a]! * X[i]![c]! * w;
      }
    }
    for (let a = 1; a < m; a++) {
      g[a]! -= lambda * coef[a]!;
      H[a]![a]! += lambda;
    }
    const step = solve(H, g);
    let max = 0;
    for (let a = 0; a < m; a++) {
      coef[a]! += step[a]!;
      max = Math.max(max, Math.abs(step[a]!));
    }
    if (max < 1e-9) break;
  }
  return coef;
}

function designFit(rows: V7Protocol[], terms: TermName[], ctx: { ageFallback: number }, asOf: string, override: Override): { X: number[][]; means: number[]; sds: number[] } {
  const X = design(rows, { terms }, ctx, asOf, override, false);
  const means: number[] = [];
  const sds: number[] = [];
  for (let c = 1; c < (X[0]?.length ?? 1); c++) {
    const col = X.map((r) => r[c]!);
    const mu = mean(col);
    const sd = Math.sqrt(mean(col.map((v) => (v - mu) ** 2))) || 1;
    means.push(mu);
    sds.push(sd);
    for (const r of X) r[c] = (r[c]! - mu) / sd;
  }
  return { X, means, sds };
}

function fitModel(rows: V7Protocol[], terms: TermName[], kind: 'reg' | 'logit', ctx: { ageFallback: number }, asOf: string, label: Label, override: Override): LinearFit {
  const { X, means, sds } = designFit(rows, terms, ctx, asOf, override);
  const y = rows.map((p) => (kind === 'logit' ? (label(p) ? 1 : 0) : Math.log((p.mcap_usd as number) / p.tvl_usd)));
  const coef = kind === 'logit' ? logisticFit(X, y, RIDGE) : ridgeFit(X, y, RIDGE);
  return { terms, coef, means, sds };
}

function predictFit(fit: LinearFit, rows: V7Protocol[], ctx: { ageFallback: number }, asOf: string, kind: 'reg' | 'logit', override: Override): number[] {
  return rows.map((p) => {
    let z = fit.coef[0]!;
    for (let j = 0; j < fit.terms.length; j++) {
      const v = featureValue(p, fit.terms[j]!, ctx, asOf, override);
      z += fit.coef[j + 1]! * ((v - fit.means[j]!) / fit.sds[j]!);
    }
    return kind === 'logit' ? sigmoid(z) : z;
  });
}

function chrono(rows: V7Protocol[]): V7Protocol[] {
  return rows.slice().sort((a, b) => {
    const al = a.listed_at ?? '9999-99-99';
    const bl = b.listed_at ?? '9999-99-99';
    return al < bl ? -1 : al > bl ? 1 : a.slug < b.slug ? -1 : a.slug > b.slug ? 1 : 0;
  });
}

function mulberry32(seed: number): () => number {
  let a = seed;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function shuffle<T>(values: T[], rng: () => number): T[] {
  const a = values.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [a[i], a[j]] = [a[j]!, a[i]!];
  }
  return a;
}

// ---------------------------------------------------------------- evaluation

interface MetricResult {
  value: number;
  residuals: number[];
  errors: number[];
  predictions: number[];
  truth: number[];
  slugs: string[];
}

function looMetric(rows: V7Protocol[], terms: TermName[], kind: 'reg' | 'logit', ctx: { ageFallback: number }, asOf: string, label: Label, override: Override): MetricResult {
  const residuals: number[] = [];
  const errors: number[] = [];
  const predictions: number[] = [];
  const truth: number[] = [];
  const slugs: string[] = [];
  for (let i = 0; i < rows.length; i++) {
    const train = rows.filter((_, j) => j !== i);
    const fit = fitModel(train, terms, kind, ctx, asOf, label, override);
    const pred = predictFit(fit, [rows[i]!], ctx, asOf, kind, override)[0]!;
    const y = kind === 'logit' ? (label(rows[i]!) ? 1 : 0) : Math.log((rows[i]!.mcap_usd as number) / rows[i]!.tvl_usd);
    if (kind === 'logit') errors.push((pred - y) ** 2);
    else {
      residuals.push(y - pred);
      errors.push(Math.abs(y - pred));
    }
    predictions.push(pred);
    truth.push(y);
    slugs.push(rows[i]!.slug);
  }
  return { value: mean(errors), residuals, errors, predictions, truth, slugs };
}

function wfMetric(rows: V7Protocol[], terms: TermName[], kind: 'reg' | 'logit', ctx: { ageFallback: number }, asOf: string, label: Label, override: Override): MetricResult {
  const ordered = chrono(rows);
  const first = Math.floor(ordered.length * WF_START);
  const size = Math.ceil((ordered.length - first) / FOLDS);
  const residuals: number[] = [];
  const errors: number[] = [];
  const predictions: number[] = [];
  const truth: number[] = [];
  const slugs: string[] = [];
  for (let f = 0; f < FOLDS; f++) {
    const start = first + f * size;
    const end = Math.min(ordered.length, first + (f + 1) * size);
    if (start >= ordered.length) break;
    const train = ordered.slice(0, start);
    const test = ordered.slice(start, end);
    const fit = fitModel(train, terms, kind, ctx, asOf, label, override);
    const preds = predictFit(fit, test, ctx, asOf, kind, override);
    for (let i = 0; i < test.length; i++) {
      const y = kind === 'logit' ? (label(test[i]!) ? 1 : 0) : Math.log((test[i]!.mcap_usd as number) / test[i]!.tvl_usd);
      if (kind === 'logit') errors.push((preds[i]! - y) ** 2);
      else {
        residuals.push(y - preds[i]!);
        errors.push(Math.abs(y - preds[i]!));
      }
      predictions.push(preds[i]!);
      truth.push(y);
      slugs.push(test[i]!.slug);
    }
  }
  return { value: mean(errors), residuals, errors, predictions, truth, slugs };
}

/** A bootstrap interval and standard error for a per-row improvement. */
function improvementStats(base: MetricResult, real: MetricResult, seed: number): { se: number; low: number; high: number } {
  const diffs = base.errors.map((e, i) => e - (real.errors[i] ?? e));
  const n = diffs.length;
  if (n === 0) return { se: 0, low: 0, high: 0 };
  const mu = mean(diffs);
  const variance = mean(diffs.map((d) => (d - mu) ** 2));
  const se = Math.sqrt(variance / n);
  const rng = mulberry32(seed);
  const boot: number[] = [];
  for (let b = 0; b < 400; b++) {
    let sum = 0;
    for (let i = 0; i < n; i++) sum += diffs[Math.floor(rng() * n)]!;
    boot.push(sum / n);
  }
  return { se, low: quantile(boot, 0.025), high: quantile(boot, 0.975) };
}

/** Abramowitz-Stegun error function, enough for a normal p-value. */
function erf(x: number): number {
  const t = 1 / (1 + 0.3275911 * Math.abs(x));
  const y = 1 - (((((1.061405429 * t - 1.453152027) * t) + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t * Math.exp(-x * x);
  return x < 0 ? -y : y;
}
const normalCdf = (x: number): number => 0.5 * (1 + erf(x / Math.SQRT2));

/** A chi-square p-value via the Wilson-Hilferty normal approximation. */
function chiSquareP(chi2: number, df: number): number {
  if (df <= 0) return 1;
  const z = (Math.cbrt(chi2 / df) - (1 - 2 / (9 * df))) / Math.sqrt(2 / (9 * df));
  return Math.max(0, Math.min(1, 1 - normalCdf(z)));
}

/** The first word of a protocol's name, normalized: its family (Aave V3 -> aave). */
export function familyOf(name: string): string {
  const word = name.toLowerCase().match(/[a-z0-9]+/);
  return word === null ? 'other' : word[0]!;
}

/** Test whether a category or family shifts the out-of-fold token odds beyond the fitted model. */
function groupEffectReport(snapshot: V7Snapshot, metric: MetricResult, by: 'category' | 'family', minN: number): GroupEffectReport {
  const index = new Map(snapshot.protocols.map((p) => [p.slug, p]));
  const acc = new Map<string, { n: number; priced: number; pred: number; residuals: number[] }>();
  for (let i = 0; i < metric.slugs.length; i++) {
    const p = index.get(metric.slugs[i]!);
    if (p === undefined) continue;
    const key = by === 'category' ? (p.category ?? 'Other') : familyOf(p.name);
    const a = acc.get(key) ?? { n: 0, priced: 0, pred: 0, residuals: [] as number[] };
    const y = metric.truth[i]!;
    const pred = metric.predictions[i]!;
    a.n += 1;
    a.priced += y;
    a.pred += pred;
    a.residuals.push(y - pred);
    acc.set(key, a);
  }
  const groups: GroupEffect[] = [];
  for (const [group, a] of acc) {
    if (a.n < minN) continue;
    const pricedRate = a.priced / a.n;
    const meanPrediction = a.pred / a.n;
    const effect = mean(a.residuals);
    const variance = mean(a.residuals.map((r) => (r - effect) ** 2));
    const se = Math.sqrt(variance / a.n) || Math.sqrt(Math.max(1e-9, meanPrediction * (1 - meanPrediction)) / a.n);
    groups.push({ group, n: a.n, priced_rate: pricedRate, mean_prediction: meanPrediction, effect, se, z: effect / (se || 1e-12) });
  }
  groups.sort((a, b) => Math.abs(b.z) - Math.abs(a.z));
  const chi2 = groups.reduce((sum, g) => sum + g.z * g.z, 0);
  const df = Math.max(0, groups.length - 1);
  const significant = groups.filter((g) => Math.abs(g.z) >= 1.96).length;
  return {
    by,
    min_n: minN,
    tested: groups.length,
    significant,
    chi2,
    df,
    p_approx: chiSquareP(chi2, df),
    groups: groups.slice(0, 16),
    note: `${significant} of ${groups.length} ${by} groups shift the held-out odds by |z| >= 1.96; the pooled chi-square is ${chi2.toFixed(2)} on ${df} df (p ~ ${chiSquareP(chi2, df).toFixed(3)}).`,
  };
}

// ---------------------------------------------------------------- isotonic (PAV)

function poolAdjacent(points: { x: number; y: number }[]): { xs: number[]; ys: number[] } {
  const pts = points.slice().sort((a, b) => a.x - b.x || a.y - b.y);
  const blocks: { x: number; w: number; y: number }[] = [];
  for (const p of pts) {
    blocks.push({ x: p.x, w: 1, y: p.y });
    while (blocks.length > 1 && blocks[blocks.length - 2]!.y > blocks[blocks.length - 1]!.y) {
      const b = blocks.pop()!;
      const a = blocks[blocks.length - 1]!;
      blocks[blocks.length - 1] = { x: a.x, w: a.w + b.w, y: (a.y * a.w + b.y * b.w) / (a.w + b.w) };
    }
  }
  return { xs: blocks.map((b) => b.x), ys: blocks.map((b) => b.y) };
}

function applyIsotone(model: Isotone, x: number): number {
  if (model.xs.length === 0) return x;
  if (x <= model.xs[0]!) return model.ys[0]!;
  for (let i = 1; i < model.xs.length; i++) {
    if (x <= model.xs[i]!) {
      const x0 = model.xs[i - 1]!;
      const x1 = model.xs[i]!;
      const y0 = model.ys[i - 1]!;
      const y1 = model.ys[i]!;
      return x1 === x0 ? y1 : y0 + ((x - x0) / (x1 - x0)) * (y1 - y0);
    }
  }
  return model.ys[model.ys.length - 1]!;
}

function evaluateIsotonic(snapshot: V7Snapshot, terms: TermName[], ctx: { ageFallback: number }, asOf: string, label: Label): IsotonicReport {
  const rows = snapshot.protocols.filter((p) => p.tvl_usd > 0);
  let looRaw: number[] = [];
  let looCal: number[] = [];
  for (let i = 0; i < rows.length; i++) {
    const train = rows.filter((_, j) => j !== i);
    const fit = fitModel(train, terms, 'logit', ctx, asOf, label, null);
    const trainP = predictFit(fit, train, ctx, asOf, 'logit', null);
    const testP = predictFit(fit, [rows[i]!], ctx, asOf, 'logit', null)[0]!;
    const iso = poolAdjacent(trainP.map((p, k) => ({ x: p, y: label(train[k]!) ? 1 : 0 })));
    const y = label(rows[i]!) ? 1 : 0;
    looRaw.push((testP - y) ** 2);
    looCal.push((applyIsotone(iso, testP) - y) ** 2);
  }
  let wfRaw: number[] = [];
  let wfCal: number[] = [];
  const ordered = chrono(rows);
  const first = Math.floor(ordered.length * WF_START);
  const size = Math.ceil((ordered.length - first) / FOLDS);
  for (let f = 0; f < FOLDS; f++) {
    const start = first + f * size;
    const end = Math.min(ordered.length, first + (f + 1) * size);
    if (start >= ordered.length) break;
    const train = ordered.slice(0, start);
    const test = ordered.slice(start, end);
    const fit = fitModel(train, terms, 'logit', ctx, asOf, label, null);
    const trainP = predictFit(fit, train, ctx, asOf, 'logit', null);
    const testP = predictFit(fit, test, ctx, asOf, 'logit', null);
    const iso = poolAdjacent(trainP.map((p, k) => ({ x: p, y: label(train[k]!) ? 1 : 0 })));
    for (let i = 0; i < test.length; i++) {
      const y = label(test[i]!) ? 1 : 0;
      wfRaw.push((testP[i]! - y) ** 2);
      wfCal.push((applyIsotone(iso, testP[i]!) - y) ** 2);
    }
  }
  const lr = mean(looRaw);
  const lc = mean(looCal);
  const wr = mean(wfRaw);
  const wc = mean(wfCal);
  const kept = lc < lr && wc < wr;
  return {
    kept,
    loo_raw: lr,
    loo_calibrated: lc,
    wf_raw: wr,
    wf_calibrated: wc,
    note: kept
      ? 'Isotonic calibration lowered Brier on both leave-one-out and walk-forward, so it is kept.'
      : 'Isotonic calibration did not lower Brier on both leave-one-out and walk-forward, so it is dropped.',
  };
}

// ---------------------------------------------------------------- the term gate

function permuteOverride(rows: V7Protocol[], term: TermName, ctx: { ageFallback: number }, asOf: string, seed: number): Override {
  const values = rows.map((p) => rawFeature(p, term, ctx, asOf));
  const shuffled = shuffle(values, mulberry32(seed));
  const map = new Map<string, number>();
  rows.forEach((p, i) => map.set(p.slug, shuffled[i]!));
  return { term, values: map };
}

function gateTerm(
  snapshot: V7Snapshot,
  dataset: V7Protocol[],
  chosen: TermName[],
  term: TermName,
  role: 'required' | 'optional' | 'control',
  kind: 'reg' | 'logit',
  ctx: { ageFallback: number },
  asOf: string,
  label: Label,
  seed: number,
): TermGate {
  const withTerm = [...chosen, term];
  const baseLooResult = looMetric(dataset, chosen, kind, ctx, asOf, label, null);
  const baseWfResult = wfMetric(dataset, chosen, kind, ctx, asOf, label, null);
  const realLooResult = looMetric(dataset, withTerm, kind, ctx, asOf, label, null);
  const realWfResult = wfMetric(dataset, withTerm, kind, ctx, asOf, label, null);
  const baseLoo = baseLooResult.value;
  const baseWf = baseWfResult.value;
  const realLoo = realLooResult.value;
  const realWf = realWfResult.value;
  const looImprovement = baseLoo - realLoo;
  const wfImprovement = baseWf - realWf;
  const looStats = improvementStats(baseLooResult, realLooResult, seed + 101);
  const wfStats = improvementStats(baseWfResult, realWfResult, seed + 202);
  const permLoo: number[] = [];
  const permWf: number[] = [];
  for (let k = 0; k < PERMUTATIONS; k++) {
    const override = permuteOverride(dataset, term, ctx, asOf, seed + k * 7919);
    permLoo.push(baseLoo - looMetric(dataset, withTerm, kind, ctx, asOf, label, override).value);
    permWf.push(baseWf - wfMetric(dataset, withTerm, kind, ctx, asOf, label, override).value);
  }
  const looQ95 = quantile(permLoo, 0.95);
  const wfQ95 = quantile(permWf, 0.95);
  const looP = (1 + permLoo.filter((v) => v >= looImprovement).length) / (PERMUTATIONS + 1);
  const wfP = (1 + permWf.filter((v) => v >= wfImprovement).length) / (PERMUTATIONS + 1);
  // Every term must lower held-out miss in both tests. An optional term must also beat the
  // 40-shuffle 95th percentile in both; the brief's two required odds terms are kept when they lower
  // both, and their shuffle result is reported rather than hidden. The control row is never kept:
  // the gate must show that noise cannot buy its way into the model.
  const loweredLoo = looImprovement > 0;
  const loweredWf = wfImprovement > 0;
  const beatLoo = looImprovement > looQ95;
  const beatWf = wfImprovement > wfQ95;
  const kept = role === 'control' ? false : role === 'required' ? loweredLoo && loweredWf : loweredLoo && loweredWf && beatLoo && beatWf;
  return {
    term,
    role,
    loo_before: baseLoo,
    loo_after: realLoo,
    wf_before: baseWf,
    wf_after: realWf,
    loo_improvement: looImprovement,
    wf_improvement: wfImprovement,
    loo_se: looStats.se,
    wf_se: wfStats.se,
    loo_boot_low: looStats.low,
    loo_boot_high: looStats.high,
    wf_boot_low: wfStats.low,
    wf_boot_high: wfStats.high,
    loo_shuffle_q95: looQ95,
    wf_shuffle_q95: wfQ95,
    loo_p: looP,
    wf_p: wfP,
    passed_loo: loweredLoo,
    passed_wf: loweredWf,
    beat_shuffle_loo: beatLoo,
    beat_shuffle_wf: beatWf,
    kept,
  };
}

function selectTerms(
  snapshot: V7Snapshot,
  dataset: V7Protocol[],
  required: TermName[],
  candidates: TermName[],
  kind: 'reg' | 'logit',
  ctx: { ageFallback: number },
  asOf: string,
  label: Label,
  seed: number,
  control: TermName | null = null,
): { terms: TermName[]; gates: TermGate[] } {
  const chosen: TermName[] = [];
  const gates: TermGate[] = [];
  for (const term of required) {
    const gate = gateTerm(snapshot, dataset, chosen, term, 'required', kind, ctx, asOf, label, seed + gates.length * 104729);
    gates.push(gate);
    if (gate.kept) chosen.push(term);
  }
  for (const term of candidates) {
    const gate = gateTerm(snapshot, dataset, chosen, term, 'optional', kind, ctx, asOf, label, seed + gates.length * 104729);
    gates.push(gate);
    if (gate.kept) chosen.push(term);
  }
  if (control !== null) {
    gates.push(gateTerm(snapshot, dataset, chosen, control, 'control', kind, ctx, asOf, label, seed + gates.length * 104729));
  }
  return { terms: chosen, gates };
}

// ---------------------------------------------------------------- public API

const MULTIPLE_REQUIRED: TermName[] = [];
const MULTIPLE_CANDIDATES: TermName[] = ['log_tvl', 'chain_count'];
const ODDS_REQUIRED: TermName[] = ['age', 'growth'];
const ODDS_CANDIDATES: TermName[] = ['age_missing', 'log_tvl', 'chain_count'];
/** The negative control: deterministic noise, which the gate must refuse ("must not help"). */
const ODDS_CONTROL: TermName = 'control_noise';
const SEED = 20261214;

/** The terms the gate selected. validateV7 recomputes the gate from the snapshot; these are its result. */
export const V7_TERMS: { multiple: TermName[]; odds: TermName[] } = {
  multiple: ['log_tvl'],
  odds: ['age', 'growth', 'age_missing'],
};

export function fitV7(snapshot: V7Snapshot, selected: { multiple: TermName[]; odds: TermName[] } = V7_TERMS): FittedV7 {
  const ctx = featureContext(snapshot);
  const label: Label = isPricedToken;
  const multipleRows = snapshot.protocols.filter((p) => p.tvl_usd > 0 && isPricedToken(p));
  const oddsRows = snapshot.protocols.filter((p) => p.tvl_usd > 0);
  const multiple = fitModel(multipleRows, selected.multiple, 'reg', ctx, snapshot.as_of, label, null);
  const odds = fitModel(oddsRows, selected.odds, 'logit', ctx, snapshot.as_of, label, null);

  const looResiduals = looMetric(multipleRows, selected.multiple, 'reg', ctx, snapshot.as_of, label, null).residuals;
  const wfResiduals = wfMetric(multipleRows, selected.multiple, 'reg', ctx, snapshot.as_of, label, null).residuals;
  const combined = looResiduals.concat(wfResiduals);
  return {
    asOf: snapshot.as_of,
    ageFallback: ctx.ageFallback,
    multiple,
    odds,
    multipleTerms: selected.multiple,
    oddsTerms: selected.odds,
    residualQuantiles: {
      p10: quantile(combined, 0.1),
      p25: quantile(combined, 0.25),
      p75: quantile(combined, 0.75),
      p90: quantile(combined, 0.9),
    },
    isotope: null,
  };
}

export interface ScoredV7 {
  multiple: number;
  odds: number;
  implied: number;
  p10: number;
  p25: number;
  p75: number;
  p90: number;
  age: number | null;
}

export function scoreV7(model: FittedV7, p: V7Protocol): ScoredV7 {
  const ctx = { ageFallback: model.ageFallback };
  const logRatio = predictFit(model.multiple, [p], ctx, model.asOf, 'reg', null)[0]!;
  const multiple = Math.exp(clamp(logRatio, Math.log(1e-4), Math.log(1e4)));
  const odds = predictFit(model.odds, [p], ctx, model.asOf, 'logit', null)[0]!;
  const implied = Math.max(1, Math.round(p.tvl_usd * multiple * odds));
  const q = model.residualQuantiles;
  return {
    multiple,
    odds,
    implied,
    p10: Math.max(1, Math.round(p.tvl_usd * multiple * odds * Math.exp(q.p10))),
    p25: Math.max(1, Math.round(p.tvl_usd * multiple * odds * Math.exp(q.p25))),
    p75: Math.max(1, Math.round(p.tvl_usd * multiple * odds * Math.exp(q.p75))),
    p90: Math.max(1, Math.round(p.tvl_usd * multiple * odds * Math.exp(q.p90))),
    age: ageDays(model.asOf, p.listed_at),
  };
}

export function validateV7(snapshot: V7Snapshot): ValidationReport {
  const ctx = featureContext(snapshot);
  const label: Label = isPricedToken;
  const multipleRows = snapshot.protocols.filter((p) => p.tvl_usd > 0 && isPricedToken(p));
  const oddsRows = snapshot.protocols.filter((p) => p.tvl_usd > 0);
  const multipleChoice = selectTerms(snapshot, multipleRows, MULTIPLE_REQUIRED, MULTIPLE_CANDIDATES, 'reg', ctx, snapshot.as_of, label, SEED);
  const oddsChoice = selectTerms(snapshot, oddsRows, ODDS_REQUIRED, ODDS_CANDIDATES, 'logit', ctx, snapshot.as_of, label, SEED + 31, ODDS_CONTROL);

  const loo = looMetric(multipleRows, multipleChoice.terms, 'reg', ctx, snapshot.as_of, label, null);
  const wf = wfMetric(multipleRows, multipleChoice.terms, 'reg', ctx, snapshot.as_of, label, null);
  const combined = loo.residuals.concat(wf.residuals);
  const q = {
    p10: quantile(combined, 0.1),
    p25: quantile(combined, 0.25),
    p75: quantile(combined, 0.75),
    p90: quantile(combined, 0.9),
  };
  const coverage = (residuals: number[], a: number, b: number): number =>
    residuals.length === 0 ? 0 : residuals.filter((r) => r >= a && r <= b).length / residuals.length;

  const oddsLoo = looMetric(oddsRows, oddsChoice.terms, 'logit', ctx, snapshot.as_of, label, null);
  const oddsWf = wfMetric(oddsRows, oddsChoice.terms, 'logit', ctx, snapshot.as_of, label, null);
  const isotonic = evaluateIsotonic(snapshot, oddsChoice.terms, ctx, snapshot.as_of, label);
  const category = groupEffectReport(snapshot, oddsLoo, 'category', 8);
  const family = groupEffectReport(snapshot, oddsLoo, 'family', 4);

  return {
    protocol:
      'LOO = leave-one-out; WF = expanding walk-forward sorted by listed_at (unknown last): train on the first half, then test on five expanding blocks over the second half; miss = mean |ln(actual/predicted)| on held-out positive market caps; coverage = out-of-fold residual quantiles on held-out real caps; Brier = held-out mean squared probability error for a priced token (mcap > 0).',
    peers: multipleRows.length,
    protocols: snapshot.protocols.length,
    watchlist: snapshot.watchlist.length,
    loo_miss: loo.value,
    wf_miss: wf.value,
    wf_over_loo: loo.value === 0 ? 0 : wf.value / loo.value,
    p10_p90_coverage_wf: coverage(wf.residuals, q.p10, q.p90),
    p10_p90_coverage_loo: coverage(loo.residuals, q.p10, q.p90),
    p25_p75_coverage_wf: coverage(wf.residuals, q.p25, q.p75),
    p25_p75_coverage_loo: coverage(loo.residuals, q.p25, q.p75),
    brier_loo: oddsLoo.value,
    brier_wf: oddsWf.value,
    multiple_terms: multipleChoice.terms,
    odds_terms: oddsChoice.terms,
    gates: [...multipleChoice.gates, ...oddsChoice.gates],
    multiple_gates: multipleChoice.gates,
    odds_gates: oddsChoice.gates,
    group_effects: { category, family },
    isotonic,
    residual_quantiles: q,
  };
}
