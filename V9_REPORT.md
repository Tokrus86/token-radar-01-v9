# Token Radar v9 — build report

## Result

- Board: **198 rows** = 40 watchlist protocols + 158 early pre-token protocols; ranks 1..198, non-rising implied value, every watchlist slug covered (40/40).
- Full ledger: **758 protocols**.
- Integrity strip now hashes **main.ts**, not `board.json`: `5e6191e5b97cc87b118c9abe812f4dce0c957e3b4bd3233940a026a8e7df96e6`.
- Accounting partition is **8 sectors**, summing to 758: DEX 146 · Lending 169 · Bridge 94 · Staking 114 · Yield 68 · Derivatives 37 · RWA 50 · Other 80.
- Board checksum is still emitted for the data: `7fc98761bbe0c3f3983087a49a1e68b59975a46931f4cb009324eb439c9ac421`.
- Dossier: **726,748 bytes**, under the 753,203-byte limit and the 1.5 MiB gate.
- Dashboard source: **61,896 bytes**, under the 65,536-byte cap.
- Screenshots: board **1440×1070 / 207,156 B**, detail **1440×1440 / 132,116 B**, validation **1440×850 / 158,338 B** — all whole JPEGs within the size and dimension caps. The detail shot was regenerated from the v9 build (Steakhouse drawer, quality 80 progressive JPEG).
- Two runs produced byte-identical `board.json`, `ledger.json`, `data.js` and `dossier.json`.

## What changed

- The main board frame now shows **13 full protocol rows** (was 10), while keeping the board, KPI strip, integrity strip, tabs, filters and farm economics in the same frame.
- The board frame now carries the proof directly, not only the Validation tab or drawer:
  - both term tables, **value-term gate** and **odds-term gate**, with LOO/WF Δ ± SE;
  - the **range honesty** table for P10–P90 and P25–P75, with LOO/WF coverage and residual floor/ceiling;
  - a **value decomposition vs kiencx** for the top row: TVL × peer-median headline, our fitted multiple, our token odds, our implied value and the ratio. For Steakhouse, ours is **11.5%** of the kiencx-style headline, and the token-odds factor is the gap.
- The integrity strip is bound to **main.ts** (`main_checksum` computed in `main.ts`), and the 758-protocol partition is rendered as **8 sectors** instead of the old 3-row token-status split.
- All v8 features were kept: per-row drop/cost/net/net-per-hour and exit-TVL rule, farm verdicts from economics, FARM default sorted by net/hour, nearest priced peers, sensitivity grid, T-bill benchmark, CSV/JSON export, plan-size/drop-share/horizon sliders, bootstrap/SE, control-must-not-help, category/family effects, dark tabs, category/chain filters, P25–P75 range bars, KPI and integrity strip.
- Mission unchanged: `lib/model.ts`, `lib/v7.ts` and `lib/validation.json` were not edited.

## Verification

Model validation is unchanged and still reproduces the v8 numbers from the sealed snapshot:

| Metric | Value |
| --- | ---: |
| LOO miss | **1.595634** |
| Walk-forward miss | **1.803793** |
| WF / LOO miss | **1.130x** |
| P10–P90 coverage (WF) | **78.13%** |
| P10–P90 coverage (LOO) | **79.69%** |
| P25–P75 coverage (WF) | **45.31%** |
| P25–P75 coverage (LOO) | **52.34%** |
| Odds Brier (LOO) | **0.134164** |
| Odds Brier (WF) | **0.114861** |
| Terms kept | multiple `log_tvl`; odds `age`, `growth`, `age_missing` |
| Category effects | 3 of 18 at |z| ≥ 1.96, pooled p ≈ 0.021 |
| Family effects | 8 of 9 at |z| ≥ 1.96, pooled p ≈ 0.000 |

Local checks passed:

- 198 board rows, ranks exactly 1..198, non-rising implied value, 198 distinct values.
- Every row has 10 farm steps, each within 20–600 characters.
- 40/40 watchlist protocols covered; 758 ledger rows; 8 sectors sum to 758.
- 3 whole JPEG screenshots within byte and dimension caps.
- Dossier rebuilt byte-for-byte by `buildDossier`.
- No `http://` or `https://` in dashboard HTML/CSS/JS, and no network imports.

Kit check (latest kit, offline, `--worktree`): **4 passed, 1 failed, 15 skipped**, plus 5 submission-time checks. The only failure is `transcripts_present` because no transcript bundle was uploaded. Passing local checks: `competition_open`, `snapshot`, `license_osi`, `entrypoint`.

No commit, submission, bundle, push, remote or login/register was performed. `.makefun/freshness.json` and `LICENSE` were not changed.

## Files touched

- `main.ts` — main.ts checksum and 8-sector partition added to the integrity payload.
- `dashboard/index.html`, `dashboard/app.css`, `dashboard/app.js` — compact v9 board frame, proof band, 13-row board, kiencx decomposition and 8-sector strip.
- `screenshots/1-board.jpg`, `screenshots/2-detail.jpg`, `screenshots/3-validation.jpg` — regenerated from the v9 build.
- `V9_REPORT.md` — this report.

## Verifikasi independen (oleh pembangun, 2026-12-06)
- main.ts dijalankan ulang: dossier 726.748 byte, sha256 ff2c92e179c3d073e685ee5d1e31c2c8bc7440c219d0f9d5475d4b2c8844505, identik byte-demi-byte dengan run sebelumnya.
- board.json v8 dan v9 sha256 identik (7fc98761bbe0...): implied Steakhouse $10.641.920 di keduanya; verdict v8 sendiri: "$424 drop against $62 of cost, $362 net and $69/hour" — sama dengan yang tampil di board v9 (net/jam $69,45).
- Catatan: contoh $674/$592 di brief tugas tidak cocok dengan board.json v8 pada default ($1.000 / 1,00% / 90 hari) dan aritmetikanya tidak konsisten (674-62=612); ekonomi v9 setia pada v8.
- Kit check terbaru (kit diunduh 2026-12-06, `makefun check --worktree --repo .`): 4 lolos, 1 gagal (transcripts_present), 15 dilewati, 5 hanya saat submit.
- Ketiga screenshot dilihat langsung: board 1440x1070 (13 baris, kedua tabel term, range honesty, dekomposisi, integrity main.ts, 8 sektor), detail 1440x1440 (drawer Steakhouse), validation 1440x850.
