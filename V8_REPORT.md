# Token Radar v8 — build report

## Result

- Ranked board: **198 rows** = 40 watchlist protocols + 158 pre-token protocols below the watchlist floor.
- Set aside as already trading: **24** live-token protocols.
- Full ledger: **758 protocols** = 128 priced + 288 token/no-cap + 342 pre-token.
- Total snapshot TVL: **$465,699,305,866**.
- Board implied value: **$249,608,570**; ledger-implied total: **$2,988,820,729**.
- Board checksum (`sha256` of `board.json`): `7fc98761bbe0c3f3983087a49a1e68b59975a46931f4cb009324eb439c9ac421`.
- Dossier: **674,766 bytes**, under the 753,203-byte target and the 1.5 MiB dossier gate.
- Dashboard source text in the dossier: **62,163 bytes**, under the 65,536-byte cap.
- Screenshots: three JPEGs — board 1440×1000 (**175,143 B**), detail 1440×1200 (**113,979 B**), validation 1440×1000 (**168,849 B**).
- Two local runs produced byte-identical `board.json`, `data.js` and `dossier.json`.

## Model

`implied value = TVL × fitted multiple × token odds`

- Multiple fit: ridge regression of `ln(value / TVL)` on `log_tvl` over **128** positive-market-cap peers.
- Odds fit: logistic model over the full snapshot, label = positive market cap.
- Selection: leave-one-out and expanding walk-forward, five expanding blocks over the second half, 40 shuffles per term.
- Intervals: combined LOO + walk-forward out-of-fold residual quantiles, not nominal widths.
- Terms kept: multiple `log_tvl`; odds `age`, `growth`, `age_missing`.
- Isotonic calibration dropped: it raised Brier on both tests.

### Held-out numbers

| Metric | v8 | Leader |
| --- | ---: | ---: |
| WF / LOO miss | **1.13x** | 2.53x |
| P10–P90 coverage (WF) | **78.13%** | 76% |
| P25–P75 coverage (WF) | **45.31%** | — |
| Odds Brier (LOO) | **0.134164** | 0.215 |
| Odds Brier (WF) | **0.114861** | 0.215 |
| LOO miss | 1.595634 | — |
| WF miss | 1.803793 | — |
| P10–P90 coverage (LOO) | 79.69% | — |
| P25–P75 coverage (LOO) | 52.34% | — |

### K2 controls

- `control_noise` is a deterministic pseudo-random feature with no protocol information. The gate refuses it: LOO improvement **−0.0004 ± 0.0001** (q95 0.0003, p 0.805) and WF **−0.0002 ± 0.0003** (q95 0.0003, p 0.659).
- Every term row now carries the per-row standard error and a 400-resample bootstrap interval in addition to the 40-shuffle q95 and p.
- Category test: 3 of 18 groups at |z| ≥ 1.96; pooled chi-square 30.86 on 17 df (p ≈ 0.021).
- Protocol-family test: 8 of 9 family groups at |z| ≥ 1.96; pooled chi-square 319.92 on 8 df. These groups have only 4–5 members and mostly no priced token, so the z values are small-sample diagnostics, not a term admission. The board does not add a family feature; the declared term gate remains the only admission path.

## Dashboard

Dark, local, no network. Features kept from v7 and restored from v6:

- Board / Ledger / Validation tabs.
- Search, category, chain, verdict and sort controls; FARM is the default, sorted by net per hour.
- Farm economics in every main-table row: estimated drop, cost, net, net per hour and exit TVL.
- Sliders for plan size, drop share and horizon; CSV and JSON exports.
- Per-row detail drawer with value decomposition, nearest priced peers, peer-median implied value, farm economics, T-bill benchmark, sensitivity grid, measured interval and ten-step farm plan.
- Range bars show the P25–P75 core and the implied-value marker; measured coverage is printed instead of assumed.
- Integrity strip shows board SHA-256, row counts, watchlist coverage, total TVL, total implied value and the **758 = 128 + 288 + 342** partition.
- Validation view carries both term tables with SE/bootstrap/q95/p, range-honesty coverage, category/family effects and the isotonic result.

## Verification

```sh
node scripts/validate.ts --input .kit/input/snapshot.json
MAKEFUN_OUTPUT_DIR=out node main.ts --input .kit/input/snapshot.json
```

Local checks passed:

- 198 board rows, ranks exactly 1..198, non-rising implied value.
- Every row has 10 farm steps, each within 20–600 characters.
- 40/40 watchlist protocols covered; 758 ledger rows.
- 3 whole JPEG screenshots within byte and dimension caps.
- Dossier rebuilt byte-for-byte by `buildDossier`.
- No `http://` or `https://` in dashboard HTML/CSS/JS; the footer names the source without its address.
- The board screenshot shows at least 10 rows plus the KPI strip, term table and integrity strip in one 1440×1000 frame.

Kit check: **4 passed, 1 failed, 15 skipped**. The only failure is `transcripts_present` because no transcript bundle was uploaded. Every static repository check passed. No submission, login, registration, claim, status check, keypair creation or bundle was performed.

## Relevant files

- `lib/v7.ts` — fitting, LOO/WF, shuffle gate, bootstrap errors, control term, category/family tests, residual intervals.
- `lib/model.ts` — board, ledger, radar payload, farm economics, farm plans, snapshot parsing, integrity partition.
- `scripts/validate.ts` — reproducible validation report writer.
- `VALIDATION.md`, `lib/validation.json` — measured results.
- `main.ts` — writes `board.json`, `ledger.json`, `data.js`, dashboard, screenshots and dossier.
- `dashboard/index.html`, `dashboard/app.css`, `dashboard/app.js` — dark v8 dashboard.
- `screenshots/1-board.jpg`, `2-detail.jpg`, `3-validation.jpg`.
