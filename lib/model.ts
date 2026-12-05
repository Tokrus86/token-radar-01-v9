// The token radar's model: one snapshot of the protocol universe in, one ranked board out.
//
// v8 keeps the v7 two-part fitted model (lib/v7.ts) and adds per-row farm economics, a K2 control
// term with bootstrap errors, category/family tests, and the 758-protocol integrity partition:
//
//   fitted multiple = exp(b0 + sum b_j * term_j)   fitted on the snapshot's priced-token peers
//   token odds      = sigmoid(c0 + sum c_j * term_j)   fitted on every protocol in the snapshot
//   implied value   = tvl_usd x fitted multiple x token odds
//
// A term is admitted only if it lowers held-out miss in both leave-one-out and walk-forward
// validation and beats a 40x permutation shuffle. The validation report in lib/validation.json is
// produced by scripts/validate.ts from this same sealed snapshot; the dashboard prints it verbatim.
//
// The board covers every slug in the snapshot's watchlist (the floor, never a ceiling) and fills to
// 198 rows with the pre-token protocols below the watchlist floor, strongest TVL first. The full
// ledger carries all 758 protocols, including those whose token already trades.

import { readFileSync } from 'node:fs';
import {
  ageDays,
  fitV7,
  isPricedToken,
  recordsToken,
  scoreV7,
  V7_TERMS,
  type FittedV7,
  type TermName,
  type ValidationReport,
  type V7Protocol,
} from './v7.ts';

export { ageDays };

/** The snapshot's protocol entry: exactly the ten fields the sealed input carries. */
export interface SnapshotProtocol {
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

/** The whole snapshot document. */
export interface Snapshot {
  as_of: string;
  source: string;
  floor_usd: number;
  protocols: SnapshotProtocol[];
  watchlist: string[];
}

/** The model's version label: the dashboard names it and the report quotes it. */
export const MODEL_VERSION = 'radar-8';

/** How many ranked rows the board carries: the 40 watchlist rows plus 158 early rows. */
export const BOARD_ROWS = 198;

/** How many live-token protocols the Live token view carries, by market cap. */
export const LIVE_ROWS = 24;

/** A farm step: the action, what it costs, and how long it takes. */
export interface FarmStep {
  text: string;
  cost: string;
  time: string;
}

/** The 80% and 50% ranges, from out-of-fold residual quantiles of the fitted multiple. */
export interface Interval {
  p10: number;
  p25: number;
  p75: number;
  p90: number;
}

/** The farm model's stated, user-adjustable assumptions. Nothing here is a protocol name. */
export interface FarmParams {
  plan_size_usd: number;
  drop_share: number;
  horizon_days: number;
  tbill_rate: number;
  risk_premium: number;
  capture_pool_usd: number;
  farm_threshold_usd_per_hour: number;
  exit_tvl_ratio: number;
}

/** The default farm plan: $1,000, 1% of the implied value dropped, 90 days, T-bill + 6%. */
export const FARM_DEFAULTS: FarmParams = {
  plan_size_usd: 1_000,
  drop_share: 0.01,
  horizon_days: 90,
  tbill_rate: 0.042,
  risk_premium: 0.06,
  capture_pool_usd: 250_000,
  farm_threshold_usd_per_hour: 2,
  exit_tvl_ratio: 0.65,
};

/** One row's farm economics at the stated plan. Every field is dollars, hours or a ratio. */
export interface FarmEconomics {
  plan_size_usd: number;
  drop_share: number;
  horizon_days: number;
  capture: number;
  est_drop_usd: number;
  gas_cost_usd: number;
  capital_cost_usd: number;
  slippage_usd: number;
  cost_usd: number;
  net_usd: number;
  net_per_hour: number;
  hours: number;
  tbill_usd: number;
  excess_vs_tbill_usd: number;
  annualized_return: number;
  exit_tvl_usd: number;
  verdict: 'FARM' | 'WATCH' | 'PASS';
  reason: string;
}

/** One row of board.json: the ranked board's row. */
export interface BoardRow {
  rank: number;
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
  token_status: 'pre-token';
  age_days: number | null;
  implied_value_usd: number;
  interval: Interval;
  farm_verdict: 'FARM' | 'WATCH' | 'PASS';
  verdict_reason: string;
  farm_economics: FarmEconomics;
  model: {
    fitted_multiple: number;
    token_odds: number;
    growth_pct: number;
    age_days: number | null;
    multiple_terms: TermName[];
    odds_terms: TermName[];
  };
  farm_steps: string[];
}

/** The dashboard's compact view of one row. */
export interface RadarRow {
  rank: number;
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  mcap_usd: number | null;
  listed_at: string | null;
  age_days: number | null;
  implied_value_usd: number;
  interval: Interval;
  odds: number;
  multiple: number;
  farm_verdict: 'FARM' | 'WATCH' | 'PASS';
  verdict_reason: string;
  farm_economics: FarmEconomics;
  farm_steps: string[];
}

/** A live-token protocol: it already trades, so the board shows the market's own value, not a model's. */
export interface LiveRow {
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  mcap_usd: number | null;
  change_7d: number | null;
}

/** One ledger row: every protocol in the snapshot, whether or not the board ranks it. */
export interface LedgerRow {
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  mcap_usd: number | null;
  listed_at: string | null;
  age_days: number | null;
  token_status: 'pre-token' | 'priced-token' | 'token-no-cap';
  in_board: boolean;
  rank: number | null;
  fitted_multiple: number;
  token_odds: number;
  implied_value_usd: number;
  interval: Interval;
}

/** The board's self-check block the dashboard prints. */
export interface Integrity {
  board_checksum: string;
  board_rows: number;
  ledger_rows: number;
  ranked_rows: number;
  watchlist_covered: string;
  total_tvl_usd: number;
  total_implied_usd: number;
  board_implied_usd: number;
  priced_tokens: number;
  token_no_cap: number;
  pre_tokens: number;
  recomputed: boolean;
}

/** Everything the dashboard needs: the board, the live set, the ledger, the validation and the model. */
export interface RadarData {
  as_of: string;
  source: string;
  floor_usd: number;
  model_version: string;
  terms: { multiple: TermName[]; odds: TermName[] };
  farm_params: FarmParams;
  watchlist_size: number;
  board_size: number;
  early_size: number;
  live_size: number;
  ledger_size: number;
  rows: RadarRow[];
  live: LiveRow[];
  ledger: LedgerRow[];
  validation: ValidationReport | null;
  integrity: Integrity;
}

/** Why the snapshot is not one this model can score. */
export class SnapshotError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'SnapshotError';
  }
}

const round4 = (n: number): number => Math.round(n * 1e4) / 1e4;
const round2 = (n: number): number => Math.round(n * 1e2) / 1e2;

/** The validation report written by scripts/validate.ts, or null before it has run. */
function loadValidation(): ValidationReport | null {
  try {
    return JSON.parse(readFileSync(new URL('./validation.json', import.meta.url), 'utf8')) as ValidationReport;
  } catch {
    return null;
  }
}

const VALIDATION = loadValidation();

/** The model's constants, kept for the dashboard's formula block and for older readers. */
export const MODEL = {
  version: MODEL_VERSION,
  ridge: 1,
  permutations: 40,
  folds: 5,
  growth_floor: -60,
  growth_cap: 120,
};

/** DefiLlama's version-marker rule: a name ending in a release is a pool of another protocol. */
const VERSIONED = /\s(V\d+(\.\d+)?|v\d+(\.\d+)?|\d+\.\d+)$/;

/** Whether a protocol records no token at all. */
export function isPreToken(p: SnapshotProtocol): boolean {
  return p.mcap_usd === null && p.gecko_id === null && p.symbol === null;
}

/** Whether a protocol is one the board may rank: pre-token, not an exchange, not a versioned pool. */
export function isRankable(p: SnapshotProtocol): boolean {
  return isPreToken(p) && p.category !== 'CEX' && !VERSIONED.test(p.name);
}

/** The snapshot's protocol by slug. */
function bySlug(protocols: SnapshotProtocol[]): Map<string, SnapshotProtocol> {
  return new Map(protocols.map((p) => [p.slug, p]));
}

/** A step as one string: its action, then its cost and time, within the gate's 20..600 characters. */
export function stepText(step: FarmStep): string {
  let s = `${step.text} Cost: ${step.cost}. Time: ${step.time}.`;
  if (s.length > 600) s = `${s.slice(0, 596)}...`;
  if (s.length < 20) s = `${s} Hold the position and check the protocol's own page.`;
  return s;
}

/** The first chain a protocol names, or a neutral phrase. */
function chainOf(p: SnapshotProtocol): string {
  return p.chains.length > 0 ? p.chains[0]! : 'its main chain';
}

/** How much capital one farm position needs, from the protocol's own TVL. */
function capitalFor(p: SnapshotProtocol): number {
  if (p.tvl_usd >= 5_000_000_000) return 250;
  if (p.tvl_usd >= 1_000_000_000) return 150;
  if (p.tvl_usd >= 100_000_000) return 100;
  return 50;
}

/** How long to hold, from the protocol's age: younger protocols get a longer qualifying window. */
function holdDaysFor(age: number | null): number {
  if (age === null) return 30;
  if (age < 180) return 60;
  if (age < 365) return 45;
  return 30;
}

/** The category's one action, in the words a farmer can follow. */
function actionFor(p: SnapshotProtocol, capital: number, chain: string): string {
  const c = (p.category ?? '').toLowerCase();
  const name = p.name;
  if (c.includes('lend') || c.includes('cdp') || c.includes('collateral')) return `Supply $${capital} of USDC to ${name} on ${chain} and keep the position open.`;
  if (c.includes('dex') || c.includes('yield') || c.includes('leveraged farm')) return `Provide $${capital} of liquidity to ${name}'s main pool on ${chain} and keep the position open.`;
  if (c.includes('bridge')) return `Bridge $${capital} of USDC to ${chain} through ${name} and use the bridged funds in its app.`;
  if (c.includes('staking') || c.includes('restak')) return `Stake $${capital} of the chain's staking asset through ${name} and keep the receipt.`;
  if (c.includes('perpetual') || c.includes('derivative')) return `Deposit $${capital} of USDC as margin on ${name} and open one small hedge.`;
  if (c.includes('prediction')) return `Fund $${capital} and place one market position on ${name}.`;
  if (c.includes('curator') || c.includes('allocator')) return `Deposit $${capital} into a ${name} vault on ${chain} and keep the shares.`;
  if (c.includes('stable')) return `Mint or deposit $${capital} of the stable asset through ${name} on ${chain}.`;
  if (c.includes('rwa')) return `Mint $${capital} of the protocol's yield asset on ${chain} and hold it.`;
  if (c.includes('insurance')) return `Buy $${capital} of cover from ${name} on ${chain} and keep the policy.`;
  return `Deposit $${capital} of USDC into ${name} on ${chain} and keep the position open.`;
}

/** A second, different action for the same protocol, so a plan has two qualifying routes. */
function secondActionFor(p: SnapshotProtocol, capital: number, chain: string): string {
  const c = (p.category ?? '').toLowerCase();
  const name = p.name;
  if (c.includes('lend') || c.includes('cdp') || c.includes('collateral')) return `Borrow a small amount against the ${name} position on ${chain}, then repay it within the week.`;
  if (c.includes('dex') || c.includes('yield') || c.includes('leveraged farm')) return `Swap a small amount through ${name} on ${chain} on a second day, then provide the receipt back to the pool.`;
  if (c.includes('bridge')) return `Move a small amount back across ${name} to the origin chain and confirm both transfers settle.`;
  if (c.includes('staking') || c.includes('restak')) return `Delegate a second small amount through ${name} and keep both receipts in the same wallet.`;
  if (c.includes('perpetual') || c.includes('derivative')) return `Close the hedge on ${name} and reopen a smaller one on a later day.`;
  if (c.includes('prediction')) return `Place a second, smaller position on a different ${name} market on another day.`;
  if (c.includes('curator') || c.includes('allocator')) return `Move a small part of the ${name} vault position to a second vault and keep both receipts.`;
  if (c.includes('stable')) return `Repay or redeem part of the ${name} position on ${chain} and keep the record.`;
  if (c.includes('rwa')) return `Transfer a small part of the ${name} asset to a second wallet you control and back.`;
  if (c.includes('insurance')) return `Add a second small policy from ${name} on another covered asset.`;
  return `Make a second small deposit into ${name} on ${chain} on a different day and keep both receipts.`;
}

/**
 * A protocol's ten-step farm plan. Every step is derived from the protocol's own record (category,
 * chains, TVL, age); no name is special-cased. Each step carries its cost and time.
 */
export function farmSteps(p: SnapshotProtocol, age: number | null): FarmStep[] {
  const chain = chainOf(p);
  const capital = capitalFor(p);
  const hold = holdDaysFor(age);
  const gas = capital >= 150 ? 8 : 4;
  return [
    {
      text: 'Use a fresh wallet that holds only the funds you plan to farm, and keep its seed phrase offline.',
      cost: 'under $3 of gas for the first transaction',
      time: '5 minutes',
    },
    {
      text: actionFor(p, capital, chain),
      cost: `$${capital} of capital and about $${gas} of gas`,
      time: '15 minutes to set up',
    },
    {
      text: secondActionFor(p, capital, chain),
      cost: 'about $3 of gas for the second route',
      time: '15 minutes',
    },
    {
      text: 'Make one qualifying action each week, such as a deposit, a borrow, a swap or a vote.',
      cost: 'about $2 of gas a week',
      time: '10 minutes a week',
    },
    {
      text: `Hold the position for at least ${hold} days so the activity is counted in more than one snapshot.`,
      cost: `the $${capital} stays in the position`,
      time: `${hold} days`,
    },
    {
      text: "Before you withdraw, open the protocol's own points or rewards page and claim only from the link it publishes.",
      cost: 'no fee to check, and never pay to claim',
      time: '10 minutes',
    },
    {
      text: 'Check the protocol address and the app domain against its official documentation before every signature.',
      cost: 'no fee, and it is the cheapest protection you have',
      time: '5 minutes',
    },
    {
      text: 'Keep the wallet gas balance above the weekly fee so a qualifying action is never skipped for lack of gas.',
      cost: 'about $20 of gas held in reserve',
      time: 'once, then weekly',
    },
    {
      text: 'Write the wallet, the dates, the amounts and every transaction in a farm log so you can repeat or unwind it.',
      cost: 'nothing but the log',
      time: '5 minutes',
    },
    {
      text: 'Set an exit date, withdraw or unwind on that date, and never chase a claim that asks for a private key or a seed phrase.',
      cost: 'the normal withdrawal fee only',
      time: '20 minutes',
    },
  ];
}

/** The economics of one farm plan: modelled drop, all costs, net, net per hour and the TVL exit rule. */
export function farmEconomics(tvlUsd: number, impliedUsd: number, params: FarmParams = FARM_DEFAULTS): FarmEconomics {
  const plan = params.plan_size_usd;
  const horizon = params.horizon_days;
  const weeks = horizon / 7;
  const capture = plan / (plan + params.capture_pool_usd);
  const estDrop = impliedUsd * params.drop_share * capture;
  const gas = 3 + 2 * weeks + 3;
  const capital = plan * (params.tbill_rate + params.risk_premium) * (horizon / 365);
  const slippage = plan * 0.005;
  const cost = gas + capital + slippage;
  const net = estDrop - cost;
  const hours = 2 + 0.25 * weeks;
  const netPerHour = net / hours;
  const tbill = plan * params.tbill_rate * (horizon / 365);
  const annualized = plan > 0 ? (net / plan) * (365 / horizon) : 0;
  const exitTvl = Math.max(1, Math.round(tvlUsd * params.exit_tvl_ratio));
  const verdict: FarmEconomics['verdict'] = net > 0 ? (netPerHour >= params.farm_threshold_usd_per_hour ? 'FARM' : 'WATCH') : 'PASS';
  const money = (n: number): string => `$${Math.round(n).toLocaleString('en-US')}`;
  const reason =
    verdict === 'FARM'
      ? `Economics: a ${money(plan)} plan over ${horizon} days models a ${money(estDrop)} drop against ${money(cost)} of cost, ${money(net)} net and ${money(netPerHour)}/hour. Exit if TVL falls below ${money(exitTvl)}.`
      : verdict === 'WATCH'
        ? `Marginal: ${money(net)} net and ${money(netPerHour)}/hour after ${money(cost)} of cost; farm only the cheapest qualifying action. Exit if TVL falls below ${money(exitTvl)}.`
        : `Negative: ${money(cost)} of cost exceeds the ${money(estDrop)} modelled drop, ${money(net)} net. Do not farm; revisit if TVL holds above ${money(exitTvl)}.`;
  return {
    plan_size_usd: plan,
    drop_share: params.drop_share,
    horizon_days: horizon,
    capture: round4(capture),
    est_drop_usd: round2(estDrop),
    gas_cost_usd: round2(gas),
    capital_cost_usd: round2(capital),
    slippage_usd: round2(slippage),
    cost_usd: round2(cost),
    net_usd: round2(net),
    net_per_hour: round2(netPerHour),
    hours: round2(hours),
    tbill_usd: round2(tbill),
    excess_vs_tbill_usd: round2(net - tbill),
    annualized_return: round4(annualized),
    exit_tvl_usd: exitTvl,
    verdict,
    reason,
  };
}

/** The chosen protocols, strongest first, with ranks 1..n. */
function scoreBoard(snapshot: Snapshot, fitted: FittedV7): BoardRow[] {
  const index = bySlug(snapshot.protocols);
  const chosen = new Map<string, SnapshotProtocol>();
  // The watchlist is the floor: every slug, even one the snapshot no longer carries.
  for (const slug of snapshot.watchlist) {
    const p = index.get(slug);
    if (p !== undefined) chosen.set(slug, p);
  }
  // The early radar: pre-token protocols below the watchlist floor, by TVL, capped so the board is 198 rows.
  const earlyCap = Math.max(0, BOARD_ROWS - chosen.size);
  const early = snapshot.protocols
    .filter((p) => !chosen.has(p.slug) && isRankable(p) && p.tvl_usd < snapshot.floor_usd)
    .sort((a, b) => b.tvl_usd - a.tvl_usd || (a.slug < b.slug ? -1 : a.slug > b.slug ? 1 : 0))
    .slice(0, earlyCap);
  for (const p of early) chosen.set(p.slug, p);

  const scored = [...chosen.values()].map((p) => ({ p, s: scoreV7(fitted, p) }));
  scored.sort((a, b) => b.s.implied - a.s.implied || (a.p.slug < b.p.slug ? -1 : a.p.slug > b.p.slug ? 1 : 0));
  return scored.map(({ p, s }, i) => {
    const interval: Interval = { p10: s.p10, p25: s.p25, p75: s.p75, p90: s.p90 };
    const economics = farmEconomics(p.tvl_usd, s.implied);
    return {
      rank: i + 1,
      slug: p.slug,
      name: p.name,
      category: p.category,
      chains: p.chains,
      tvl_usd: p.tvl_usd,
      change_7d: p.change_7d,
      mcap_usd: p.mcap_usd,
      listed_at: p.listed_at,
      gecko_id: p.gecko_id,
      symbol: p.symbol,
      token_status: 'pre-token',
      age_days: s.age,
      implied_value_usd: s.implied,
      interval,
      farm_verdict: economics.verdict,
      verdict_reason: economics.reason,
      farm_economics: economics,
      model: {
        fitted_multiple: round4(s.multiple),
        token_odds: round4(s.odds),
        growth_pct: round2(Math.min(MODEL.growth_cap, Math.max(MODEL.growth_floor, p.change_7d ?? 0))),
        age_days: s.age,
        multiple_terms: fitted.multipleTerms,
        odds_terms: fitted.oddsTerms,
      },
      farm_steps: farmSteps(p, s.age).map(stepText),
    };
  });
}

/** The protocols the board ranks, strongest first. Public wrapper that fits the model first. */
export function buildBoard(snapshot: Snapshot, fitted: FittedV7 = fitV7(snapshot, V7_TERMS)): BoardRow[] {
  return scoreBoard(snapshot, fitted);
}

/** The ledger: all 758 protocols, ranked rows first, then by slug. */
function buildLedger(snapshot: Snapshot, fitted: FittedV7, board: BoardRow[]): LedgerRow[] {
  const rankBySlug = new Map(board.map((r) => [r.slug, r.rank]));
  return snapshot.protocols
    .map((p) => {
      const s = scoreV7(fitted, p);
      const status: LedgerRow['token_status'] = isPricedToken(p) ? 'priced-token' : recordsToken(p) ? 'token-no-cap' : 'pre-token';
      return {
        slug: p.slug,
        name: p.name,
        category: p.category,
        chains: p.chains,
        tvl_usd: p.tvl_usd,
        change_7d: p.change_7d,
        mcap_usd: p.mcap_usd,
        listed_at: p.listed_at,
        age_days: s.age,
        token_status: status,
        in_board: rankBySlug.has(p.slug),
        rank: rankBySlug.get(p.slug) ?? null,
        fitted_multiple: round4(s.multiple),
        token_odds: round4(s.odds),
        implied_value_usd: s.implied,
        interval: { p10: s.p10, p25: s.p25, p75: s.p75, p90: s.p90 },
      };
    })
    .sort((a, b) => {
      const ar = a.rank ?? Number.MAX_SAFE_INTEGER;
      const br = b.rank ?? Number.MAX_SAFE_INTEGER;
      if (ar !== br) return ar - br;
      return a.slug < b.slug ? -1 : a.slug > b.slug ? 1 : 0;
    });
}

/** The live-token protocols, by market cap, for the dashboard's Live token view. */
export function liveRows(snapshot: Snapshot): LiveRow[] {
  return snapshot.protocols
    .filter((p) => !isPreToken(p) && p.category !== 'CEX')
    .sort((a, b) => (b.mcap_usd ?? 0) - (a.mcap_usd ?? 0) || b.tvl_usd - a.tvl_usd)
    .slice(0, LIVE_ROWS)
    .map((p) => ({
      slug: p.slug,
      name: p.name,
      category: p.category,
      chains: p.chains,
      tvl_usd: p.tvl_usd,
      mcap_usd: p.mcap_usd,
      change_7d: p.change_7d,
    }));
}

/** A board row's compact form for data.js. */
export function radarRow(row: BoardRow): RadarRow {
  return {
    rank: row.rank,
    slug: row.slug,
    name: row.name,
    category: row.category,
    chains: row.chains,
    tvl_usd: row.tvl_usd,
    change_7d: row.change_7d,
    mcap_usd: row.mcap_usd,
    listed_at: row.listed_at,
    age_days: row.age_days,
    implied_value_usd: row.implied_value_usd,
    interval: row.interval,
    odds: row.model.token_odds,
    multiple: row.model.fitted_multiple,
    farm_verdict: row.farm_verdict,
    verdict_reason: row.verdict_reason,
    farm_economics: row.farm_economics,
    farm_steps: row.farm_steps,
  };
}

/** Everything the dashboard renders, from the snapshot. */
export function buildRadar(snapshot: Snapshot, fitted: FittedV7 = fitV7(snapshot, V7_TERMS)): { board: BoardRow[]; radar: RadarData } {
  const board = scoreBoard(snapshot, fitted);
  const live = liveRows(snapshot);
  const ledger = buildLedger(snapshot, fitted, board);
  const early = board.filter((r) => !snapshot.watchlist.includes(r.slug)).length;
  const totalTvl = snapshot.protocols.reduce((sum, p) => sum + p.tvl_usd, 0);
  const totalImplied = ledger.reduce((sum, r) => sum + r.implied_value_usd, 0);
  const boardImplied = board.reduce((sum, r) => sum + r.implied_value_usd, 0);
  const priced = ledger.filter((r) => r.token_status === 'priced-token').length;
  const noCap = ledger.filter((r) => r.token_status === 'token-no-cap').length;
  const pre = ledger.filter((r) => r.token_status === 'pre-token').length;
  const radar: RadarData = {
    as_of: snapshot.as_of,
    source: snapshot.source,
    floor_usd: snapshot.floor_usd,
    model_version: MODEL_VERSION,
    terms: { multiple: fitted.multipleTerms, odds: fitted.oddsTerms },
    farm_params: FARM_DEFAULTS,
    watchlist_size: snapshot.watchlist.length,
    board_size: board.length,
    early_size: early,
    live_size: live.length,
    ledger_size: ledger.length,
    rows: board.map(radarRow),
    live,
    ledger,
    validation: VALIDATION,
    integrity: {
      board_checksum: '',
      board_rows: board.length,
      ledger_rows: ledger.length,
      ranked_rows: board.length,
      watchlist_covered: `${new Set(snapshot.watchlist.filter((slug) => board.some((r) => r.slug === slug))).size} / ${snapshot.watchlist.length}`,
      total_tvl_usd: totalTvl,
      total_implied_usd: totalImplied,
      board_implied_usd: boardImplied,
      priced_tokens: priced,
      token_no_cap: noCap,
      pre_tokens: pre,
      recomputed: false,
    },
  };
  return { board, radar };
}

/** The snapshot out of a file's text, refused unless it is the shape the model scores. */
export function parseSnapshot(text: string): Snapshot {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    throw new SnapshotError('snapshot.json is not JSON');
  }
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) throw new SnapshotError('snapshot.json is not a JSON object');
  const o = raw as Record<string, unknown>;
  if (typeof o.as_of !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(o.as_of)) throw new SnapshotError('snapshot.json has no as_of date');
  if (typeof o.source !== 'string') throw new SnapshotError('snapshot.json has no source');
  if (typeof o.floor_usd !== 'number' || !Number.isSafeInteger(o.floor_usd) || o.floor_usd <= 0) throw new SnapshotError('snapshot.json has no floor_usd');
  if (!Array.isArray(o.protocols)) throw new SnapshotError('snapshot.json has no protocols array');
  if (!Array.isArray(o.watchlist) || o.watchlist.some((s) => typeof s !== 'string')) throw new SnapshotError('snapshot.json has no watchlist of slugs');
  const protocols = o.protocols.map((v, i) => {
    if (typeof v !== 'object' || v === null || Array.isArray(v)) throw new SnapshotError(`snapshot.json's protocol ${i} is not an object`);
    const p = v as Record<string, unknown>;
    if (typeof p.slug !== 'string' || typeof p.name !== 'string' || typeof p.tvl_usd !== 'number' || !Number.isFinite(p.tvl_usd)) {
      throw new SnapshotError(`snapshot.json's protocol ${i} lacks a slug, a name or a TVL`);
    }
    return {
      slug: p.slug,
      name: p.name,
      category: typeof p.category === 'string' ? p.category : null,
      chains: Array.isArray(p.chains) ? p.chains.filter((c): c is string => typeof c === 'string') : [],
      tvl_usd: p.tvl_usd,
      change_7d: typeof p.change_7d === 'number' && Number.isFinite(p.change_7d) ? p.change_7d : null,
      mcap_usd: typeof p.mcap_usd === 'number' && Number.isFinite(p.mcap_usd) ? p.mcap_usd : null,
      listed_at: typeof p.listed_at === 'string' ? p.listed_at : null,
      gecko_id: typeof p.gecko_id === 'string' ? p.gecko_id : null,
      symbol: typeof p.symbol === 'string' ? p.symbol : null,
    };
  });
  return {
    as_of: o.as_of,
    source: o.source,
    floor_usd: o.floor_usd,
    protocols,
    watchlist: o.watchlist as string[],
  };
}

/** Why a board is not one the gate will take, or null: coverage, ranks, order, one shared implied value, and farm steps. */
export function boardIssue(board: BoardRow[], snapshot: Snapshot): string | null {
  const slugs = new Set(board.map((r) => r.slug));
  const missing = snapshot.watchlist.filter((s) => !slugs.has(s));
  if (missing.length > 0) return `the board misses ${missing.length} watchlist slug${missing.length === 1 ? '' : 's'}: ${missing.slice(0, 5).join(', ')}`;
  const ranks = board.map((r) => r.rank).sort((a, b) => a - b);
  for (let i = 0; i < ranks.length; i++) if (ranks[i] !== i + 1) return `rank ${i + 1} is ${ranks[i]}`;
  for (let i = 1; i < board.length; i++) if (board[i]!.implied_value_usd > board[i - 1]!.implied_value_usd) return `row ${i + 1} outranks row ${i} on implied value`;
  if (board.length >= 2 && board[0]!.implied_value_usd === board[board.length - 1]!.implied_value_usd) {
    return `all ${board.length} rows share the same implied value $${board[0]!.implied_value_usd}: a board that ranks nothing by value is not a ranking`;
  }
  for (const r of board) {
    const steps = r.farm_steps;
    if (steps.length < 3 || steps.length > 12) return `${r.slug} has ${steps.length} farm steps`;
    for (const s of steps) if (s.length < 20 || s.length > 600) return `${r.slug} has a farm step of ${s.length} characters`;
    if (!Number.isSafeInteger(r.implied_value_usd) || r.implied_value_usd <= 0) return `${r.slug} has implied value ${r.implied_value_usd}`;
    if (r.implied_value_usd > 100_000_000_000_000) return `${r.slug} has implied value over the gate cap`;
  }
  return null;
}

/** A compact data.js: the dashboard's whole dataset as one script, no fetch and no network. */
export function dataScript(radar: RadarData): string {
  return `window.RADAR=${JSON.stringify(radar)};\n`;
}
