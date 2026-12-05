# Token Radar v8 validation

All figures are recomputed from the sealed snapshot by `node scripts/validate.ts`.
No number is copied from the leader or claimed from a nominal interval width.

## Protocol

LOO = leave-one-out; WF = expanding walk-forward sorted by listed_at (unknown last): train on the first half, then test on five expanding blocks over the second half; miss = mean |ln(actual/predicted)| on held-out positive market caps; coverage = out-of-fold residual quantiles on held-out real caps; Brier = held-out mean squared probability error for a priced token (mcap > 0).

- Protocols in snapshot: **758**
- Protocols on the watchlist: **40**
- Priced-token peers (positive market cap, used for the multiple): **128**
- Ridge penalty: 1; permutations per term: 40; walk-forward blocks: 5; bootstrap resamples: 400.

## Headline numbers

| Metric | Value |
| --- | ---: |
| Leave-one-out miss (mean absolute log error) | **1.595634** |
| Walk-forward miss (mean absolute log error) | **1.803793** |
| Walk-forward / leave-one-out ratio | **1.130x** |
| P10-P90 coverage, walk-forward real caps | **78.13%** |
| P10-P90 coverage, leave-one-out real caps | **79.69%** |
| P25-P75 coverage, walk-forward real caps | **45.31%** |
| P25-P75 coverage, leave-one-out real caps | **52.34%** |
| Odds Brier, leave-one-out | **0.134164** |
| Odds Brier, walk-forward | **0.114861** |

## Range honesty

The board intervals are the combined out-of-fold (leave-one-out plus walk-forward) residual quantiles. Coverage below is measured on held-out real market caps, never assumed from the nominal width.

| Range | LOO coverage | WF coverage | Log-residual floor | Log-residual ceiling |
| --- | ---: | ---: | ---: | ---: |
| P10-P90 | 79.69% | 78.13% | -2.629396 | 2.293792 |
| P25-P75 | 52.34% | 45.31% | -1.211418 | 1.518949 |

## Multiple-term gate

Multiple terms kept: `log_tvl`

| Term | Role | LOO before | LOO after | LOO Δ ± SE | LOO 95% boot | LOO q95 | LOO p | WF before | WF after | WF Δ ± SE | WF 95% boot | WF q95 | WF p | Kept |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | :---: |
| log_tvl | optional | 1.7794 | 1.5956 | 0.1837 ± 0.0732 | 0.0522..0.3258 | 0.0171 | 0.024 | 1.9947 | 1.8038 | 0.1909 ± 0.1065 | -0.0174..0.4054 | 0.0454 | 0.024 | yes |
| chain_count | optional | 1.5956 | 1.5863 | 0.0093 ± 0.0157 | -0.0172..0.0426 | 0.0148 | 0.146 | 1.8038 | 1.8048 | -0.0010 ± 0.0152 | -0.0280..0.0287 | 0.0117 | 0.366 | no |

## Odds-term gate

Odds terms kept: `age`, `growth`, `age_missing`

| Term | Role | LOO before | LOO after | LOO Δ ± SE | LOO 95% boot | LOO q95 | LOO p | WF before | WF after | WF Δ ± SE | WF 95% boot | WF q95 | WF p | Kept |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | :---: |
| age | required | 0.1407 | 0.1363 | 0.0045 ± 0.0017 | 0.0013..0.0080 | 0.0001 | 0.024 | 0.1246 | 0.1182 | 0.0064 ± 0.0026 | 0.0014..0.0108 | 0.0003 | 0.024 | yes |
| growth | required | 0.1363 | 0.1361 | 0.0001 ± 0.0008 | -0.0012..0.0017 | 0.0004 | 0.122 | 0.1182 | 0.1176 | 0.0006 ± 0.0004 | -0.0002..0.0014 | 0.0003 | 0.024 | yes |
| age_missing | optional | 0.1361 | 0.1342 | 0.0020 ± 0.0015 | -0.0013..0.0051 | 0.0003 | 0.024 | 0.1176 | 0.1149 | 0.0027 ± 0.0031 | -0.0031..0.0088 | 0.0002 | 0.024 | yes |
| log_tvl | optional | 0.1342 | 0.1343 | -0.0002 ± 0.0004 | -0.0010..0.0006 | 0.0004 | 0.244 | 0.1149 | 0.1149 | -0.0001 ± 0.0004 | -0.0009..0.0007 | 0.0007 | 0.659 | no |
| chain_count | optional | 0.1342 | 0.1339 | 0.0002 ± 0.0008 | -0.0013..0.0018 | 0.0006 | 0.146 | 0.1149 | 0.1146 | 0.0003 ± 0.0009 | -0.0014..0.0020 | 0.0008 | 0.098 | no |
| control_noise | control | 0.1342 | 0.1346 | -0.0004 ± 0.0001 | -0.0006..-0.0002 | 0.0003 | 0.805 | 0.1149 | 0.1150 | -0.0002 ± 0.0003 | -0.0009..0.0004 | 0.0003 | 0.659 | must not help |

A term must lower held-out miss in both leave-one-out and walk-forward. An optional term must also beat the 95th percentile of 40 shuffled improvements in both. The brief makes age and seven-day growth required odds terms: both lower held-out miss in both tests and are kept, while their shuffle p-values are reported rather than hidden. `control_noise` is a deterministic pseudo-random feature that carries no protocol information; the same gate must refuse it ("must not help").

The ± column is the standard error of the per-row held-out improvement; the 95% interval is a 400-resample bootstrap of that mean.

## Category and protocol-family effects

### Category

3 of 18 category groups shift the held-out odds by |z| >= 1.96; the pooled chi-square is 30.86 on 17 df (p ~ 0.021).

| Group | n | Priced rate | Mean predicted | Effect | SE | z |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Risk Curators | 39 | 0.026 | 0.080 | -0.054 | 0.022 | -2.50 |
| Basis Trading | 21 | 0.333 | 0.103 | +0.230 | 0.104 | +2.21 |
| Liquid Staking | 78 | 0.115 | 0.191 | -0.075 | 0.035 | -2.12 |
| RWA | 33 | 0.273 | 0.135 | +0.137 | 0.080 | +1.72 |
| Dexs | 99 | 0.111 | 0.164 | -0.053 | 0.031 | -1.72 |
| Bridge | 55 | 0.109 | 0.177 | -0.067 | 0.041 | -1.66 |
| Yield | 39 | 0.231 | 0.143 | +0.087 | 0.063 | +1.38 |
| Onchain Capital Allocator | 29 | 0.069 | 0.130 | -0.061 | 0.049 | -1.23 |
| Derivatives | 26 | 0.077 | 0.136 | -0.059 | 0.051 | -1.16 |
| Chain | 8 | 0.125 | 0.222 | -0.097 | 0.115 | -0.85 |
| CEX | 56 | 0.161 | 0.186 | -0.025 | 0.048 | -0.51 |
| Liquidity Manager | 8 | 0.125 | 0.182 | -0.057 | 0.111 | -0.51 |
| Lending | 75 | 0.200 | 0.178 | +0.022 | 0.045 | +0.49 |
| CDP | 20 | 0.150 | 0.179 | -0.029 | 0.081 | -0.36 |
| Yield Aggregator | 23 | 0.174 | 0.195 | -0.021 | 0.071 | -0.30 |
| Canonical Bridge | 32 | 0.250 | 0.236 | +0.014 | 0.076 | +0.18 |

### Protocol family

8 of 9 family groups shift the held-out odds by |z| >= 1.96; the pooled chi-square is 319.92 on 8 df (p ~ 0.000).

| Group | n | Priced rate | Mean predicted | Effect | SE | z |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| binance | 4 | 0.000 | 0.210 | -0.210 | 0.015 | -13.90 |
| meteora | 4 | 0.000 | 0.199 | -0.199 | 0.035 | -5.63 |
| frax | 4 | 0.000 | 0.200 | -0.200 | 0.038 | -5.22 |
| lista | 4 | 0.000 | 0.163 | -0.163 | 0.042 | -3.88 |
| hyperliquid | 4 | 0.000 | 0.125 | -0.125 | 0.033 | -3.81 |
| sunswap | 4 | 0.000 | 0.153 | -0.153 | 0.040 | -3.79 |
| kinetiq | 4 | 0.000 | 0.090 | -0.090 | 0.025 | -3.55 |
| jupiter | 4 | 0.000 | 0.124 | -0.124 | 0.037 | -3.36 |
| aave | 5 | 0.200 | 0.187 | +0.013 | 0.162 | +0.08 |

Groups with at least 8 protocols for categories and 4 for families are tested; the z is the out-of-fold calibration residual over its standard error. A family is the first word of the protocol name, normalized.

## Isotonic calibration

- Isotonic calibration did not lower Brier on both leave-one-out and walk-forward, so it is dropped.
- LOO Brier raw / calibrated: 0.134164 / 0.135484
- WF Brier raw / calibrated: 0.114861 / 0.121910

## Comparison with the leader's reported weaknesses

| Claim | Leader | v8 (same held-out protocol) |
| --- | ---: | ---: |
| Walk-forward / LOO miss | 2.53x | **1.13x** |
| P10-P90 coverage | 76% | **78.13%** walk-forward, 79.69% leave-one-out |
| Odds Brier | 0.215 | **0.134164** leave-one-out, 0.114861 walk-forward |

Validation ran in 287.5s.
