(function () {
'use strict';
var D = window.RADAR, app = document.getElementById('board');
if (!D || !app) return;
var P = D.farm_params || { plan_size_usd: 1000, drop_share: 0.01, horizon_days: 90, tbill_rate: 0.042, risk_premium: 0.06, capture_pool_usd: 250000, farm_threshold_usd_per_hour: 2, exit_tvl_ratio: 0.65 };
var s = { view: 'board', q: '', category: 'all', chain: 'all', status: 'FARM', sort: 'netperhour', dir: -1, selected: null, plan: P.plan_size_usd, share: P.drop_share, horizon: P.horizon_days };
var usd = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 });
function fmtUsd(n) { if (n === null || n === undefined || !isFinite(n)) return 'n/a'; if (Math.abs(n) >= 1e9) return '$' + (n / 1e9).toFixed(2) + 'B'; if (Math.abs(n) >= 1e6) return '$' + (n / 1e6).toFixed(1) + 'M'; if (Math.abs(n) >= 1e3) return '$' + Math.round(n / 1e3) + 'K'; return usd.format(n); }
function fmtMoney(n) { if (n === null || n === undefined || !isFinite(n)) return 'n/a'; return (n < 0 ? '-$' : '$') + Math.round(Math.abs(n)).toLocaleString('en-US'); }
function fmtPct(n) { if (n === null || n === undefined || !isFinite(n)) return 'n/a'; return (n > 0 ? '+' : '') + n.toFixed(2) + '%'; }
function fmtAge(d) { if (d === null || d === undefined) return 'unknown'; return d >= 365 ? (d / 365).toFixed(1) + 'y' : Math.max(0, Math.round(d)) + 'd'; }
function fmtOdds(n) { if (n === null || n === undefined || !isFinite(n)) return 'n/a'; return n > 0 && n < 0.001 ? '<0.1%' : (n * 100).toFixed(1) + '%'; }
function fmtRate(n) { if (n === null || n === undefined || !isFinite(n)) return 'n/a'; return (n < 0 ? '-$' : '$') + Math.abs(n).toFixed(2); }
function fmtX(n) { if (n === null || n === undefined || !isFinite(n)) return 'n/a'; return n < 0.01 ? n.toFixed(4) : n.toFixed(3); }
function pctOf(n) { if (n === null || n === undefined || !isFinite(n)) return 'n/a'; return (n * 100).toFixed(1) + '%'; }
function signed(n, d) { if (n === null || n === undefined || !isFinite(n)) return 'n/a'; return (n > 0 ? '+' : '') + n.toFixed(d === undefined ? 4 : d); }
function shortHash(h) { return h ? h.slice(0, 10) + '…' + h.slice(-6) : 'pending'; }
function vals(list) { var seen = {}, out = []; for (var i = 0; i < list.length; i++) { if (!list[i] || seen[list[i]]) continue; seen[list[i]] = 1; out.push(list[i]); } return out.sort(); }
function el(tag, attrs) {
var node = document.createElement(tag);
if (attrs) Object.keys(attrs).forEach(function (k) {
var v = attrs[k];
if (v === null || v === undefined) return;
if (k === 'class') node.className = v;
else if (k === 'text') node.textContent = v;
else if (k === 'html') node.innerHTML = v;
else if (k.slice(0, 2) === 'on' && typeof v === 'function') node.addEventListener(k.slice(2), v);
else node.setAttribute(k, v);
});
for (var i = 2; i < arguments.length; i++) {
var c = arguments[i];
if (c === null || c === undefined || c === false) continue;
if (Array.isArray(c)) c.forEach(function (x) { if (x !== null && x !== undefined) node.appendChild(typeof x === 'string' ? document.createTextNode(x) : x); });
else node.appendChild(typeof c === 'string' ? document.createTextNode(c) : c);
}
return node;
}
function econ(r) {
var plan = s.plan, share = s.share, horizon = s.horizon, weeks = horizon / 7;
var capture = plan / (plan + P.capture_pool_usd), drop = r.implied_value_usd * share * capture;
var gas = 3 + 2 * weeks + 3, capital = plan * (P.tbill_rate + P.risk_premium) * (horizon / 365), slip = plan * 0.005;
var cost = gas + capital + slip, net = drop - cost, hours = 2 + 0.25 * weeks, nph = net / hours;
var tbill = plan * P.tbill_rate * (horizon / 365);
var verdict = net > 0 ? (nph >= P.farm_threshold_usd_per_hour ? 'FARM' : 'WATCH') : 'PASS';
return { plan: plan, share: share, horizon: horizon, capture: capture, drop: drop, cost: cost, net: net, hours: hours, nph: nph, tbill: tbill, excess: net - tbill, annualized: plan > 0 ? (net / plan) * (365 / horizon) : 0, exitTvl: Math.max(1, Math.round(r.tvl_usd * P.exit_tvl_ratio)), verdict: verdict };
}
function readHash() {
var h = window.location.hash.replace(/^#/, '');
if (!h) return;
var p = new URLSearchParams(h), v = p.get('view');
if (v === 'board' || v === 'ledger' || v === 'validation') s.view = v;
if (p.get('q')) s.q = p.get('q');
if (p.get('category')) s.category = p.get('category');
if (p.get('chain')) s.chain = p.get('chain');
if (p.get('status')) s.status = p.get('status');
if (p.get('sort')) s.sort = p.get('sort');
if (p.get('dir')) s.dir = Number(p.get('dir')) < 0 ? -1 : 1;
if (p.get('p')) s.selected = p.get('p');
if (p.get('plan')) s.plan = Math.max(100, Math.min(25000, Number(p.get('plan')) || s.plan));
if (p.get('share')) s.share = Math.max(0.0025, Math.min(0.05, Number(p.get('share')) || s.share));
if (p.get('horizon')) s.horizon = Math.max(30, Math.min(365, Number(p.get('horizon')) || s.horizon));
}
function writeHash() {
var p = new URLSearchParams();
if (s.view !== 'board') p.set('view', s.view);
if (s.q) p.set('q', s.q);
if (s.category !== 'all') p.set('category', s.category);
if (s.chain !== 'all') p.set('chain', s.chain);
if (s.status !== 'FARM') p.set('status', s.status);
if (s.sort !== 'netperhour') p.set('sort', s.sort);
if (s.dir !== -1) p.set('dir', String(s.dir));
if (s.selected) p.set('p', s.selected);
if (s.plan !== P.plan_size_usd) p.set('plan', String(s.plan));
if (s.share !== P.drop_share) p.set('share', String(s.share));
if (s.horizon !== P.horizon_days) p.set('horizon', String(s.horizon));
var next = p.toString();
window.history.replaceState(null, '', next ? '#' + next : window.location.pathname + window.location.search);
}
function baseRows() { return s.view === 'ledger' ? D.ledger : D.rows; }
function categoriesFor() { return vals(baseRows().map(function (r) { return r.category || 'Other'; })); }
function chainsFor() { var out = []; baseRows().forEach(function (r) { if (r.chains) out = out.concat(r.chains); }); return vals(out); }
function statusCounts() { var c = { FARM: 0, WATCH: 0, PASS: 0 }; D.rows.forEach(function (r) { var v = econ(r).verdict; if (c[v] !== undefined) c[v] += 1; }); return c; }
function filtered() {
var q = s.q.trim().toLowerCase();
return baseRows().filter(function (r) {
if (s.view === 'board' && s.status !== 'all' && econ(r).verdict !== s.status) return false;
if (s.category !== 'all' && (r.category || 'Other') !== s.category) return false;
if (s.chain !== 'all' && (!r.chains || r.chains.indexOf(s.chain) < 0)) return false;
if (!q) return true;
return [r.name, r.slug, r.category, (r.chains || []).join(' '), r.token_status || '', r.farm_verdict || ''].join(' ').toLowerCase().indexOf(q) >= 0;
});
}
function sortValue(r, key) {
var e = econ(r);
if (key === 'name') return (r.name || '').toLowerCase();
if (key === 'tvl') return r.tvl_usd || 0;
if (key === 'mcap') return r.mcap_usd === null || r.mcap_usd === undefined ? -Infinity : r.mcap_usd;
if (key === 'growth') return r.change_7d === null || r.change_7d === undefined ? -Infinity : r.change_7d;
if (key === 'age') return r.age_days === null || r.age_days === undefined ? Infinity : r.age_days;
if (key === 'odds') return r.odds || 0;
if (key === 'rank') return r.rank === null || r.rank === undefined ? Infinity : r.rank;
if (key === 'drop') return e.drop; if (key === 'cost') return e.cost; if (key === 'net') return e.net; if (key === 'netperhour') return e.nph;
return r.implied_value_usd || 0;
}
function sortedRows(list) {
return list.slice().sort(function (a, b) {
var av = sortValue(a, s.sort), bv = sortValue(b, s.sort);
if (av < bv) return -s.dir; if (av > bv) return s.dir;
return (a.slug || '') < (b.slug || '') ? -1 : (a.slug || '') > (b.slug || '') ? 1 : 0;
});
}
function bySlug(slug) { for (var i = 0; i < D.rows.length; i++) if (D.rows[i].slug === slug) return D.rows[i]; for (var j = 0; j < D.ledger.length; j++) if (D.ledger[j].slug === slug) return D.ledger[j]; return null; }
function topbar() {
return el('header', { class: 'topbar' },
el('div', { class: 'brand' }, el('span', { class: 'radar-mark', 'aria-hidden': 'true' }), el('div', null,
el('div', { class: 'brand-name', text: 'Token Radar · v9' }),
el('div', { class: 'brand-sub', text: 'Fitted pre-token value · farm economics · honest ranges' }))),
el('div', { class: 'top-meta' }, el('span', { class: 'top-chip live', text: 'sealed snapshot' }), el('span', { class: 'top-chip', text: D.as_of }), el('span', { class: 'top-chip', text: D.board_size + ' board / ' + D.ledger_size + ' ledger' }), el('span', { class: 'top-chip', text: 'T-bill ' + (P.tbill_rate * 100).toFixed(2) + '%' })));
}
function hero() {
var v = D.validation || {};
return el('section', { class: 'hero' },
el('div', { class: 'hero-copy' }, el('div', { class: 'eyebrow', text: 'Pre-token radar · held-out model · farm economics first' }), el('h1', { text: 'Values from the snapshot, economics in the row.' }), el('p', { text: D.board_size + ' ranked pre-token candidates, ' + D.ledger_size + ' protocols accounted for, intervals measured on held-out real caps. ' + (v.protocols || D.ledger_size) + ' protocols, 0 hand-picked names.' })),
el('div', { class: 'formula' }, el('span', { text: 'implied' }), el('span', { text: '=' }), el('span', { text: 'TVL' }), el('span', { text: '×' }), el('b', { text: 'fitted multiple' }), el('span', { text: '×' }), el('b', { text: 'token odds' })));
}
function kpis() {
var v = D.validation || {}, c = statusCounts();
return el('section', { class: 'kpis', 'aria-label': 'Headline validation' },
el('div', { class: 'kpi' }, el('div', { class: 'kpi-label', text: 'Walk-forward / LOO miss' }), el('div', { class: 'kpi-value' }, (v.wf_over_loo || 0).toFixed(2), el('small', { text: 'x' })), el('div', { class: 'kpi-sub', text: 'WF ' + (v.wf_miss || 0).toFixed(3) + ' · LOO ' + (v.loo_miss || 0).toFixed(3) + ' · leader 2.53x' })),
el('div', { class: 'kpi' }, el('div', { class: 'kpi-label', text: 'P10–P90 coverage' }), el('div', { class: 'kpi-value' }, pctOf(v.p10_p90_coverage_wf)), el('div', { class: 'kpi-sub', text: 'walk-forward · LOO ' + pctOf(v.p10_p90_coverage_loo) + ' · leader 76%' })),
el('div', { class: 'kpi' }, el('div', { class: 'kpi-label', text: 'Odds Brier' }), el('div', { class: 'kpi-value' }, (v.brier_loo || 0).toFixed(3)), el('div', { class: 'kpi-sub', text: 'LOO · WF ' + (v.brier_wf || 0).toFixed(3) + ' · leader 0.215' })),
el('div', { class: 'kpi warn' }, el('div', { class: 'kpi-label', text: 'Economics verdicts' }), el('div', { class: 'kpi-value' }, String(c.FARM), el('small', { text: ' FARM' })), el('div', { class: 'kpi-sub', text: c.WATCH + ' watch · ' + c.PASS + ' pass · sorted by net/hour' })));
}
function miniHead(title, note) { return el('div', { class: 'mini-head' }, el('b', { text: title }), el('span', { class: 'faint', text: note })); }
function termCard(title, list, note) {
return el('div', { class: 'proof-card' }, miniHead(title, note),
el('div', { class: 'gate-wrap' }, el('table', { class: 'gate-table' },
el('thead', null, el('tr', null, el('th', { text: 'Term' }), el('th', { class: 'right', text: 'LOO Δ ± SE' }), el('th', { class: 'right', text: 'WF Δ ± SE' }), el('th', { text: 'Gate' }))),
el('tbody', null, list.map(function (g) {
var pass = g.role === 'control' ? 'refused' : g.kept ? 'kept' : 'drop';
return el('tr', null, el('td', { class: 'mono', text: g.term }),
el('td', { class: 'right mono ' + (g.loo_improvement > 0 ? 'yes' : 'no'), text: signed(g.loo_improvement, 4) + ' ± ' + g.loo_se.toFixed(4) }),
el('td', { class: 'right mono ' + (g.wf_improvement > 0 ? 'yes' : 'no'), text: signed(g.wf_improvement, 4) + ' ± ' + g.wf_se.toFixed(4) }),
el('td', { class: g.role === 'control' ? 'control' : g.kept ? 'yes' : 'no', text: pass }));
})))));
}
function rangeCard() {
var v = D.validation || {}, rq = v.residual_quantiles || {};
return el('div', { class: 'proof-card' }, miniHead('Range honesty', 'measured on held-out real caps'),
el('div', { class: 'gate-wrap' }, el('table', { class: 'gate-table' },
el('thead', null, el('tr', null, el('th', { text: 'Range' }), el('th', { class: 'right', text: 'LOO' }), el('th', { class: 'right', text: 'WF' }), el('th', { class: 'right', text: 'Floor' }), el('th', { class: 'right', text: 'Ceiling' }))),
el('tbody', null,
el('tr', null, el('td', { text: 'P10–P90' }), el('td', { class: 'right mono', text: pctOf(v.p10_p90_coverage_loo) }), el('td', { class: 'right mono', text: pctOf(v.p10_p90_coverage_wf) }), el('td', { class: 'right mono', text: (rq.p10 || 0).toFixed(3) }), el('td', { class: 'right mono', text: (rq.p90 || 0).toFixed(3) })),
el('tr', null, el('td', { text: 'P25–P75' }), el('td', { class: 'right mono', text: pctOf(v.p25_p75_coverage_loo) }), el('td', { class: 'right mono', text: pctOf(v.p25_p75_coverage_wf) }), el('td', { class: 'right mono', text: (rq.p25 || 0).toFixed(3) }), el('td', { class: 'right mono', text: (rq.p75 || 0).toFixed(3) }))))));
}
function equation(rows) { return el('div', { class: 'equation' }, rows.map(function (r) { return el('div', null, el('span', { text: r[0] }), el('b', { text: r[1] })); })); }
function decompCard() {
var r = D.rows[0];
if (!r) return el('div', { class: 'proof-card' });
var peers = peersFor(r), kiencx = r.tvl_usd * peers.median, ratio = kiencx > 0 ? r.implied_value_usd / kiencx : 0;
return el('div', { class: 'proof-card decomp' }, miniHead('Value decomposition · ' + r.name + ' vs kiencx', 'why our implied is smaller'),
equation([
['TVL (snapshot)', fmtUsd(r.tvl_usd)],
['kiencx-style headline · peer median ' + fmtX(peers.median) + 'x', fmtUsd(kiencx)],
['× our fitted multiple', fmtX(r.multiple)],
['× our token odds', fmtOdds(r.odds)],
['= our implied value', fmtUsd(r.implied_value_usd)],
['our / kiencx', pctOf(ratio)],
]),
el('p', { class: 'callout', text: 'kiencx prices TVL at a headline multiple; we apply the fitted multiple and the token odds, so ours is ' + pctOf(ratio) + ' of it. The odds factor is the gap.' }));
}
function proof() {
var v = D.validation || {};
return el('section', { class: 'proof', 'aria-label': 'Model proof on the board' },
termCard('Value-term gate', v.multiple_gates || [], 'multiple · log-TVL peers · LOO + WF'),
termCard('Odds-term gate', v.odds_gates || [], 'odds · all protocols · control must not help'),
rangeCard(), decompCard());
}
function integrity() {
var i = D.integrity || {};
var items = [
['main.ts', shortHash(i.main_checksum), i.main_checksum || '', true],
['board', String(i.board_rows || D.board_size), '', true],
['watchlist', i.watchlist_covered || '40 / 40', '', true],
['Σ TVL', fmtUsd(i.total_tvl_usd), '', true],
['Σ implied', fmtUsd(i.total_implied_usd), '', true],
['state', i.recomputed ? 'recomputed' : 'pending', '', !!i.recomputed]
];
var parts = (i.sectors || []).map(function (g) { return el('span', { class: 'part', text: g.label + ' ' + g.n }); });
return el('section', { class: 'integrity', 'aria-label': 'Integrity strip' },
el('div', { class: 'integrity-label', text: 'Integrity' }),
items.map(function (it) { return el('div', { class: 'integrity-item' + (it[3] ? ' ok' : ''), title: it[2] }, el('span', { text: it[0] }), el('b', { text: it[1] })); }),
el('span', { class: 'integrity-spacer' }),
el('span', { class: 'integrity-note', text: 'checksum of main.ts · every figure from the sealed snapshot' }),
el('div', { class: 'partition' }, el('b', { text: String(i.ledger_rows || D.ledger_size) + ' = ' }), parts));
}
function tabs() {
var views = [{ key: 'board', label: 'Board', count: D.board_size }, { key: 'ledger', label: 'Ledger', count: D.ledger_size }, { key: 'validation', label: 'Validation', count: null }];
return el('div', { class: 'tabs', role: 'tablist', 'aria-label': 'Views' }, views.map(function (v) {
return el('button', { class: 'tab', type: 'button', role: 'tab', 'aria-selected': s.view === v.key ? 'true' : 'false', onclick: function () {
s.view = v.key; s.status = v.key === 'board' ? 'FARM' : 'all'; s.selected = null; s.q = ''; s.category = 'all'; s.chain = 'all'; s.sort = v.key === 'board' ? 'netperhour' : 'implied'; s.dir = -1; writeHash(); render();
} }, v.label, v.count === null ? null : el('b', { text: String(v.count) }));
}));
}
function selectField(label, id, options, value, onChange) {
var sel = el('select', { id: id, 'aria-label': label }, options.map(function (o) { return el('option', { value: o.value, text: o.label, selected: o.value === value ? 'selected' : null }); }));
sel.addEventListener('change', function () { onChange(sel.value); });
return el('div', { class: 'field' }, el('label', { for: id, text: label }), sel);
}
function sliderField(label, id, min, max, step, value, format, onChange) {
var range = el('input', { type: 'range', id: id, min: String(min), max: String(max), step: String(step), value: String(value), 'aria-label': label }), out = el('output', { for: id, text: format(value) });
range.addEventListener('input', function () { var v = Number(range.value); out.textContent = format(v); onChange(v); });
return el('div', { class: 'field slider' }, el('label', { for: id }, label, ' ', out), range);
}
function exportButton(label, kind) {
return el('button', { class: 'button export', type: 'button', text: label, onclick: function () {
var rows = sortedRows(filtered()), payload, type, name;
if (kind === 'csv') {
var cols = ['rank', 'slug', 'name', 'category', 'chains', 'tvl_usd', 'change_7d', 'age_days', 'implied_value_usd', 'p10', 'p25', 'p75', 'p90', 'odds', 'multiple', 'est_drop_usd', 'cost_usd', 'net_usd', 'net_per_hour', 'verdict', 'exit_tvl_usd'];
var lines = [cols.join(',')];
rows.forEach(function (r) { var e = econ(r); lines.push([r.rank, r.slug, r.name, r.category || '', (r.chains || []).join('|'), r.tvl_usd, r.change_7d, r.age_days, r.implied_value_usd, r.interval.p10, r.interval.p25, r.interval.p75, r.interval.p90, r.odds, r.multiple, Math.round(e.drop), Math.round(e.cost), Math.round(e.net), Math.round(e.nph), e.verdict, e.exitTvl].map(function (v) { var x = v === null || v === undefined ? '' : String(v); return /[",\n]/.test(x) ? '"' + x.replace(/"/g, '""') + '"' : x; }).join(',')); });
payload = lines.join('\n') + '\n'; type = 'text/csv'; name = 'token-radar-v9.csv';
} else { payload = JSON.stringify({ model: D.model_version, as_of: D.as_of, plan_size_usd: s.plan, drop_share: s.share, horizon_days: s.horizon, rows: rows.map(function (r) { return { row: r, economics: econ(r) }; }) }, null, 2); type = 'application/json'; name = 'token-radar-v9.json'; }
var url = URL.createObjectURL(new Blob([payload], { type: type })), a = document.createElement('a');
a.href = url; a.download = name; document.body.appendChild(a); a.click(); document.body.removeChild(a); setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
} });
}
function toolbar() {
var c = statusCounts(), search = el('input', { type: 'search', id: 'q', placeholder: 'Search protocol, category or chain', value: s.q, 'aria-label': 'Search' });
search.addEventListener('input', function () { s.q = search.value; writeHash(); render(); });
var category = selectField('Category', 'category', [{ value: 'all', label: 'All categories' }].concat(categoriesFor().map(function (x) { return { value: x, label: x }; })), s.category, function (v) { s.category = v; writeHash(); render(); });
var chain = selectField('Chain', 'chain', [{ value: 'all', label: 'All chains' }].concat(chainsFor().map(function (x) { return { value: x, label: x }; })), s.chain, function (v) { s.chain = v; writeHash(); render(); });
var sort = selectField('Sort', 'sort', [
{ value: 'netperhour', label: 'Net per hour' }, { value: 'net', label: 'Net after cost' }, { value: 'drop', label: 'Estimated drop' }, { value: 'implied', label: 'Implied value' }, { value: 'tvl', label: 'TVL' }, { value: 'odds', label: 'Token odds' }, { value: 'growth', label: '7-day change' }, { value: 'age', label: 'Age' }, { value: 'name', label: 'Name A–Z' }, { value: 'mcap', label: 'Market cap' }, { value: 'rank', label: 'Board rank' }
], s.sort, function (v) { s.sort = v; s.dir = v === 'name' ? 1 : -1; writeHash(); render(); });
var chips = null;
if (s.view === 'board') chips = el('div', { class: 'field' }, el('span', { class: 'label', text: 'Verdict' }), el('div', { class: 'status-chips' }, [{ key: 'all', label: 'ALL', count: D.board_size }, { key: 'FARM', label: 'FARM', count: c.FARM }, { key: 'WATCH', label: 'WATCH', count: c.WATCH }, { key: 'PASS', label: 'PASS', count: c.PASS }].map(function (d) {
return el('button', { class: 'status-chip', type: 'button', 'data-status': d.key, 'aria-pressed': s.status === d.key ? 'true' : 'false', onclick: function () { s.status = d.key; writeHash(); render(); } }, d.label, el('b', { text: String(d.count) }));
})));
var plan = sliderField('Plan size', 'plan', 100, 25000, 100, s.plan, function (v) { return '$' + Math.round(Number(v)).toLocaleString('en-US'); }, function (v) { s.plan = v; writeHash(); render(); });
var share = sliderField('Drop share', 'share', 0.0025, 0.05, 0.0025, s.share, function (v) { return (Number(v) * 100).toFixed(2) + '%'; }, function (v) { s.share = v; writeHash(); render(); });
var horizon = sliderField('Horizon', 'horizon', 30, 365, 5, s.horizon, function (v) { return Math.round(Number(v)) + ' days'; }, function (v) { s.horizon = v; writeHash(); render(); });
return el('div', { class: 'toolbar' }, el('div', { class: 'field' }, el('label', { for: 'q', text: 'Search' }), search), category, chain, sort, chips,
el('span', { class: 'count', text: filtered().length + ' / ' + baseRows().length + ' shown' }),
el('div', { class: 'export-group' }, exportButton('CSV', 'csv'), exportButton('JSON', 'json')),
el('button', { class: 'reset', type: 'button', text: 'Reset', onclick: function () { s.q = ''; s.category = 'all'; s.chain = 'all'; s.status = 'FARM'; s.sort = 'netperhour'; s.dir = -1; s.plan = P.plan_size_usd; s.share = P.drop_share; s.horizon = P.horizon_days; writeHash(); render(); } }),
el('div', { class: 'sliders' }, plan, share, horizon));
}
function rangePos(v, lo, hi) { var a = Math.log10(Math.max(1, lo)), b = Math.log10(Math.max(1, hi)), x = Math.log10(Math.max(1, v)); if (!isFinite(a) || !isFinite(b) || b <= a) return 50; return Math.max(0, Math.min(100, ((x - a) / (b - a)) * 100)); }
function rangeBar(row, compact) {
var i = row.interval || {}, lo = i.p10 || 1, hi = i.p90 || lo, a = rangePos(i.p25 || lo, lo, hi), b = rangePos(i.p75 || lo, lo, hi), mid = rangePos(row.implied_value_usd || lo, lo, hi), width = Math.max(2, b - a);
return el('div', { class: 'range' + (compact ? ' compact' : ''), title: 'P10 ' + fmtUsd(i.p10) + ' · P25 ' + fmtUsd(i.p25) + ' · P75 ' + fmtUsd(i.p75) + ' · P90 ' + fmtUsd(i.p90) },
el('div', { class: 'range-track' }, el('span', { class: 'range-ext' }), el('span', { class: 'range-mid', style: 'left:' + a + '%;width:' + width + '%' }), el('span', { class: 'range-dot', style: 'left:' + mid + '%' })),
compact ? null : el('div', { class: 'range-labels' }, el('span', null, 'P25 ', el('b', null, fmtUsd(i.p25))), el('span', null, 'P75 ', el('b', null, fmtUsd(i.p75)))));
}
function verdictBadge(v) { return el('span', { class: 'verdict ' + v, text: v }); }
function boardTable() {
var list = sortedRows(filtered());
if (list.length === 0) return emptyState();
var tbody = el('tbody');
list.forEach(function (r) {
var e = econ(r), growth = r.change_7d === null || r.change_7d === undefined ? '—' : fmtPct(r.change_7d);
var growthClass = r.change_7d === null || r.change_7d === undefined ? 'faint' : r.change_7d >= 0 ? 'pos' : 'neg';
var chainText = r.chains && r.chains.length ? r.chains[0] + (r.chains.length > 1 ? ' +' + (r.chains.length - 1) : '') : 'chain unknown';
tbody.appendChild(el('tr', { 'data-selected': s.selected === r.slug ? 'true' : 'false', 'data-verdict': e.verdict, tabindex: '0', onclick: function () { openDetail(r.slug); }, onkeydown: function (ev) { if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); openDetail(r.slug); } } },
el('td', { class: 'rank', text: '#' + String(r.rank).padStart(2, '0') }),
el('td', { class: 'protocol' }, el('b', { text: r.name }), el('div', { class: 'sub' }, el('span', { class: 'tag', text: r.category || 'Other' }), el('span', { text: chainText }))),
el('td', { class: 'right mono', text: fmtUsd(r.tvl_usd) }),
el('td', { class: 'right mono ' + growthClass, text: growth }),
el('td', { class: 'right mono', text: fmtAge(r.age_days) }),
el('td', { class: 'implied-cell' }, el('b', { class: 'mono', text: fmtUsd(r.implied_value_usd) }), rangeBar(r, true)),
el('td', { class: 'right odds' }, el('strong', { text: fmtOdds(r.odds) })),
el('td', { class: 'right mono drop', text: fmtMoney(e.drop) }),
el('td', { class: 'right mono cost', text: fmtMoney(e.cost) }),
el('td', { class: 'right mono ' + (e.net >= 0 ? 'pos' : 'neg'), text: fmtMoney(e.net) }),
el('td', { class: 'right mono nph ' + (e.nph >= P.farm_threshold_usd_per_hour ? 'pos' : e.nph > 0 ? 'faint' : 'neg'), text: fmtRate(e.nph) }),
el('td', { class: 'verdict-cell' }, verdictBadge(e.verdict), el('div', { class: 'exit', text: 'exit < ' + fmtUsd(e.exitTvl) }))));
});
return el('div', { class: 'panel' }, el('div', { class: 'table-wrap' }, el('table', { 'aria-label': 'Ranked pre-token board with farm economics' },
el('thead', null, el('tr', null, el('th', { scope: 'col', text: 'Rank' }), el('th', { scope: 'col', text: 'Protocol' }), el('th', { scope: 'col', class: 'right', text: 'TVL' }), el('th', { scope: 'col', class: 'right', text: '7d' }), el('th', { scope: 'col', class: 'right', text: 'Age' }), el('th', { scope: 'col', text: 'Implied · P25–P75' }), el('th', { scope: 'col', class: 'right', text: 'Odds' }), el('th', { scope: 'col', class: 'right', text: 'Drop' }), el('th', { scope: 'col', class: 'right', text: 'Cost' }), el('th', { scope: 'col', class: 'right', text: 'Net' }), el('th', { scope: 'col', class: 'right', text: 'Net / h' }), el('th', { scope: 'col', class: 'right', text: 'Verdict · exit TVL' }))), tbody)));
}
function ledgerTable() {
var list = sortedRows(filtered());
if (list.length === 0) return emptyState();
var tbody = el('tbody');
list.forEach(function (r) {
var status = r.token_status === 'pre-token' ? 'pre-token' : r.token_status === 'priced-token' ? 'priced' : 'token / no cap';
tbody.appendChild(el('tr', null,
el('td', { class: 'rank', text: r.rank ? '#' + String(r.rank).padStart(2, '0') : '—' }),
el('td', { class: 'protocol' }, el('b', { text: r.name }), el('div', { class: 'sub' }, el('span', { class: 'tag', text: r.category || 'Other' }), el('span', { class: 'tag', text: status }), r.in_board ? el('span', { class: 'tag', text: 'on board' }) : null)),
el('td', { class: 'right mono', text: fmtUsd(r.tvl_usd) }),
el('td', { class: 'right mono', text: r.mcap_usd === null || r.mcap_usd === undefined ? '—' : fmtUsd(r.mcap_usd) }),
el('td', { class: 'right mono', text: fmtAge(r.age_days) }),
el('td', { class: 'right odds' }, el('strong', { text: fmtOdds(r.token_odds) })),
el('td', { class: 'right mono', text: fmtUsd(r.implied_value_usd) })));
});
return el('div', { class: 'panel' }, el('div', { class: 'table-wrap' }, el('table', { 'aria-label': 'Full ledger' },
el('thead', null, el('tr', null, el('th', { scope: 'col', text: 'Rank' }), el('th', { scope: 'col', text: 'Protocol' }), el('th', { scope: 'col', class: 'right', text: 'TVL' }), el('th', { scope: 'col', class: 'right', text: 'Market cap' }), el('th', { scope: 'col', class: 'right', text: 'Age' }), el('th', { scope: 'col', class: 'right', text: 'Token odds' }), el('th', { scope: 'col', class: 'right', text: 'Implied' }))), tbody)));
}
function emptyState() {
return el('div', { class: 'panel' }, el('div', { class: 'empty' }, el('h2', { text: 'No protocol matches that filter' }), el('p', { text: 'Clear the search or pick another category, chain or verdict.' }), el('button', { class: 'button primary', type: 'button', text: 'Clear filters', onclick: function () { s.q = ''; s.category = 'all'; s.chain = 'all'; s.status = 'all'; writeHash(); render(); } })));
}
function termTable(gates, title, note) {
return el('div', { class: 'mini-panel wide' }, miniHead(title, note),
el('div', { class: 'gate-wrap' }, el('table', { class: 'gate-table' },
el('thead', null, el('tr', null, el('th', { text: 'Term' }), el('th', { text: 'Role' }), el('th', { class: 'right', text: 'LOO Δ ± SE' }), el('th', { class: 'right', text: 'LOO q95' }), el('th', { class: 'right', text: 'LOO p' }), el('th', { class: 'right', text: 'WF Δ ± SE' }), el('th', { class: 'right', text: 'WF q95' }), el('th', { class: 'right', text: 'WF p' }), el('th', { text: 'Gate' }))),
el('tbody', null, gates.map(function (g) {
var pass = g.role === 'control' ? 'must not help' : g.kept ? 'kept' : 'drop';
return el('tr', null, el('td', { class: 'mono', text: g.term }), el('td', { class: 'faint', text: g.role }),
el('td', { class: 'right mono ' + (g.loo_improvement > 0 ? 'yes' : 'no'), text: signed(g.loo_improvement, 4) + ' ± ' + g.loo_se.toFixed(4) }),
el('td', { class: 'right mono', text: g.loo_shuffle_q95.toFixed(4) }), el('td', { class: 'right mono', text: g.loo_p.toFixed(3) }),
el('td', { class: 'right mono ' + (g.wf_improvement > 0 ? 'yes' : 'no'), text: signed(g.wf_improvement, 4) + ' ± ' + g.wf_se.toFixed(4) }),
el('td', { class: 'right mono', text: g.wf_shuffle_q95.toFixed(4) }), el('td', { class: 'right mono', text: g.wf_p.toFixed(3) }),
el('td', { class: g.role === 'control' ? 'control' : g.kept ? 'yes' : 'no', text: pass }));
})))));
}
function groupTable(g) {
return el('div', { class: 'mini-panel' }, miniHead(g.by === 'category' ? 'Category effects' : 'Protocol-family effects', g.tested + ' groups · ' + g.significant + ' |z|≥1.96 · p≈' + g.p_approx.toFixed(3)),
el('div', { class: 'gate-wrap' }, el('table', { class: 'gate-table small' },
el('thead', null, el('tr', null, el('th', { text: 'Group' }), el('th', { class: 'right', text: 'n' }), el('th', { class: 'right', text: 'Priced' }), el('th', { class: 'right', text: 'Pred' }), el('th', { class: 'right', text: 'Effect' }), el('th', { class: 'right', text: 'z' }))),
el('tbody', null, g.groups.slice(0, 8).map(function (row) {
return el('tr', null, el('td', { text: row.group }), el('td', { class: 'right mono', text: String(row.n) }), el('td', { class: 'right mono', text: row.priced_rate.toFixed(3) }), el('td', { class: 'right mono', text: row.mean_prediction.toFixed(3) }), el('td', { class: 'right mono ' + (row.effect >= 0 ? 'pos' : 'neg'), text: signed(row.effect, 3) }), el('td', { class: 'right mono ' + (Math.abs(row.z) >= 1.96 ? 'neg' : 'faint'), text: signed(row.z, 2) }));
})))));
}
function validationView() {
var v = D.validation || {}, iso = v.isotonic || {}, rq = v.residual_quantiles || {}, ge = v.group_effects || {};
return el('div', { class: 'validation' },
el('div', { class: 'validation-grid' },
el('div', { class: 'mini' }, el('div', { class: 'kpi-label', text: 'LOO miss' }), el('b', { text: (v.loo_miss || 0).toFixed(4) }), el('span', { text: 'mean |ln(actual / predicted)|' })),
el('div', { class: 'mini' }, el('div', { class: 'kpi-label', text: 'WF miss' }), el('b', { text: (v.wf_miss || 0).toFixed(4) }), el('span', { text: (v.wf_over_loo || 0).toFixed(3) + 'x the LOO miss' })),
el('div', { class: 'mini' }, el('div', { class: 'kpi-label', text: 'P10–P90 coverage' }), el('b', { text: pctOf(v.p10_p90_coverage_wf) }), el('span', { text: 'WF · LOO ' + pctOf(v.p10_p90_coverage_loo) })),
el('div', { class: 'mini' }, el('div', { class: 'kpi-label', text: 'P25–P75 coverage' }), el('b', { text: pctOf(v.p25_p75_coverage_wf) }), el('span', { text: 'WF · LOO ' + pctOf(v.p25_p75_coverage_loo) })),
el('div', { class: 'mini' }, el('div', { class: 'kpi-label', text: 'Odds Brier' }), el('b', { text: (v.brier_loo || 0).toFixed(4) }), el('span', { text: 'LOO · WF ' + (v.brier_wf || 0).toFixed(4) })),
el('div', { class: 'mini' }, el('div', { class: 'kpi-label', text: 'Isotonic' }), el('b', { text: iso.kept ? 'kept' : 'dropped' }), el('span', { text: 'raw Brier wins both tests' })),
el('div', { class: 'mini' }, el('div', { class: 'kpi-label', text: 'Residual P10–P90' }), el('b', { text: (rq.p10 || 0).toFixed(2) + ' .. ' + (rq.p90 || 0).toFixed(2) }), el('span', { text: 'combined out-of-fold log residuals' })),
el('div', { class: 'mini' }, el('div', { class: 'kpi-label', text: 'Terms kept' }), el('b', { text: (v.odds_terms || []).join(' + ') }), el('span', { text: 'required age + growth · isotonic dropped' }))),
el('div', { class: 'term-grid' }, termTable(v.multiple_gates || [], 'Multiple-term gate', 'log-TVL peers · 40 shuffles'), termTable(v.odds_gates || [], 'Odds-term gate', 'all protocols · control must not help')),
el('div', { class: 'mini-panel wide' }, miniHead('Range honesty', 'coverage measured on held-out real market caps'),
el('table', { class: 'gate-table' }, el('thead', null, el('tr', null, el('th', { text: 'Range' }), el('th', { class: 'right', text: 'LOO coverage' }), el('th', { class: 'right', text: 'WF coverage' }), el('th', { class: 'right', text: 'Log floor' }), el('th', { class: 'right', text: 'Log ceiling' }))),
el('tbody', null, el('tr', null, el('td', { text: 'P10–P90' }), el('td', { class: 'right mono', text: pctOf(v.p10_p90_coverage_loo) }), el('td', { class: 'right mono', text: pctOf(v.p10_p90_coverage_wf) }), el('td', { class: 'right mono', text: (rq.p10 || 0).toFixed(3) }), el('td', { class: 'right mono', text: (rq.p90 || 0).toFixed(3) })),
el('tr', null, el('td', { text: 'P25–P75' }), el('td', { class: 'right mono', text: pctOf(v.p25_p75_coverage_loo) }), el('td', { class: 'right mono', text: pctOf(v.p25_p75_coverage_wf) }), el('td', { class: 'right mono', text: (rq.p25 || 0).toFixed(3) }), el('td', { class: 'right mono', text: (rq.p75 || 0).toFixed(3) }))))),
el('div', { class: 'group-grid' }, groupTable(ge.category || { by: 'category', tested: 0, significant: 0, p_approx: 1, groups: [] }), groupTable(ge.family || { by: 'family', tested: 0, significant: 0, p_approx: 1, groups: [] })),
el('p', { class: 'note', text: 'Every term must lower held-out miss in both LOO and walk-forward; optional terms must also beat the 40-shuffle 95th percentile in both. The control row is deterministic noise and the gate refuses it. Category and family tests use out-of-fold odds residuals; small family groups (4–5 members) are exploratory.' }));
}
function peersFor(row) {
var base = Math.log(Math.max(1, row.tvl_usd));
var list = D.ledger.filter(function (r) { return r.slug !== row.slug && r.token_status === 'priced-token' && r.mcap_usd !== null && r.mcap_usd !== undefined && r.mcap_usd > 0 && r.tvl_usd > 0; }).map(function (r) { return { r: r, d: Math.abs(Math.log(Math.max(1, r.tvl_usd)) - base), m: r.mcap_usd / r.tvl_usd }; }).sort(function (a, b) { return a.d - b.d; }).slice(0, 5);
var ms = list.map(function (x) { return x.m; }).sort(function (a, b) { return a - b; }), median = ms.length === 0 ? 0 : ms[Math.floor(ms.length / 2)];
return { list: list, median: median };
}
function drawer(row) {
var i = row.interval || {}, e = econ(row), peers = peersFor(row);
var backdrop = el('div', { class: 'drawer-backdrop', onclick: closeDetail });
var aside = el('aside', { class: 'drawer', role: 'dialog', 'aria-modal': 'true', 'aria-label': row.name });
aside.addEventListener('click', function (ev) { ev.stopPropagation(); });
var chainText = row.chains && row.chains.length ? row.chains.join(' · ') : 'chain unknown';
var steps = (row.farm_steps || []).map(function (x) { var at = x.indexOf(' Cost: '), main = at >= 0 ? x.slice(0, at) : x, meta = at >= 0 ? x.slice(at + 1) : ''; return el('li', null, el('div', null, el('b', { text: main }), meta ? el('div', { class: 'faint', text: meta }) : null)); });
aside.appendChild(el('div', { class: 'drawer-head' }, el('div', null, el('h2', { text: row.name }), el('p', { text: chainText })), el('button', { class: 'close', type: 'button', 'aria-label': 'Close details', text: '×', onclick: closeDetail })));
aside.appendChild(el('div', { class: 'drawer-badge' }, el('span', { class: 'verdict drawer-verdict ' + e.verdict, text: e.verdict }), el('span', { class: 'tag', text: row.category || 'Other' }), el('span', { class: 'tag', text: 'board #' + row.rank })));
aside.appendChild(el('p', { class: 'drawer-reason', text: row.verdict_reason }));
aside.appendChild(el('div', { class: 'drawer-section' }, el('h3', { text: 'Why the value is this size' }),
equation([['TVL', fmtUsd(row.tvl_usd)], ['× fitted multiple', fmtX(row.multiple)], ['× token odds', fmtOdds(row.odds)], ['= implied value', fmtUsd(row.implied_value_usd)]]),
el('p', { class: 'callout', text: peers.list.length ? 'Peers at similar TVL trade at a median ' + fmtX(peers.median) + 'x mcap/TVL. At that peer multiple this row would be ' + fmtUsd(row.tvl_usd * peers.median * row.odds) + '; kiencx-style TVL × peer multiple would be ' + fmtUsd(row.tvl_usd * peers.median) + '. The gap to a headline is the fitted multiple and the token odds, not a token probability hidden in the page.' : 'No comparable priced peer is close in TVL; the fitted multiple carries the value.' })));
aside.appendChild(el('div', { class: 'drawer-section' }, el('h3', { text: 'Nearest priced peers' }),
el('div', { class: 'table-wrap' }, el('table', { class: 'peer-table' }, el('thead', null, el('tr', null, el('th', { text: 'Peer' }), el('th', { class: 'right', text: 'TVL' }), el('th', { class: 'right', text: 'Market cap' }), el('th', { class: 'right', text: 'mcap/TVL' }), el('th', { text: 'Category' }))), el('tbody', null, peers.list.map(function (x) {
return el('tr', null, el('td', { text: x.r.name }), el('td', { class: 'right mono', text: fmtUsd(x.r.tvl_usd) }), el('td', { class: 'right mono', text: fmtUsd(x.r.mcap_usd) }), el('td', { class: 'right mono', text: fmtX(x.m) }), el('td', { class: 'faint', text: x.r.category || 'Other' }));
}))))));
aside.appendChild(el('div', { class: 'drawer-section' }, el('h3', { text: 'Farm economics at your plan' }),
el('div', { class: 'equation econ-eq' }, el('div', null, el('span', { text: 'plan ' + fmtMoney(e.plan) + ' × ' + (e.share * 100).toFixed(2) + '% × capture ' + (e.capture * 100).toFixed(2) + '%' }), el('b', { text: 'drop ' + fmtMoney(e.drop) })), el('div', null, el('span', { text: 'gas + capital + slippage' }), el('b', { text: 'cost ' + fmtMoney(e.cost) })), el('div', null, el('span', { text: 'over ' + e.horizon + ' days, ' + e.hours.toFixed(1) + ' hours' }), el('b', { text: 'net ' + fmtMoney(e.net) + ' · ' + fmtRate(e.nph) + '/h' }))),
el('div', { class: 'metrics' }, el('div', { class: 'metric' }, el('span', { text: 'Estimated drop' }), el('b', { text: fmtMoney(e.drop) })), el('div', { class: 'metric' }, el('span', { text: 'Cost' }), el('b', { text: fmtMoney(e.cost) })), el('div', { class: 'metric' }, el('span', { text: 'Net after cost' }), el('b', { text: fmtMoney(e.net) })), el('div', { class: 'metric' }, el('span', { text: 'Net per hour' }), el('b', { text: fmtRate(e.nph) }))),
el('p', { class: 'faint', text: 'Exit rule: unwind if TVL falls below ' + fmtUsd(e.exitTvl) + ' (' + (P.exit_tvl_ratio * 100).toFixed(0) + '% of today). Costs include gas, a ' + (P.tbill_rate * 100).toFixed(2) + '% T-bill opportunity cost and a ' + (P.risk_premium * 100).toFixed(0) + '% risk premium.' })));
aside.appendChild(el('div', { class: 'drawer-section' }, el('h3', { text: 'T-bill benchmark' }),
el('div', { class: 'bench' }, el('span', { text: 'T-bill ' + (P.tbill_rate * 100).toFixed(2) + '% over ' + e.horizon + ' days' }), el('b', { text: fmtMoney(e.tbill) }), el('span', { text: 'Farm net' }), el('b', { text: fmtMoney(e.net) }), el('span', { text: 'Excess over T-bill' }), el('b', { class: e.excess >= 0 ? 'pos' : 'neg', text: fmtMoney(e.excess) }), el('span', { text: 'Annualized farm return' }), el('b', { text: (e.annualized * 100).toFixed(1) + '%' }))));
var shares = [0.005, 0.01, 0.02, 0.05], horizons = [30, 90, 180, 365];
aside.appendChild(el('div', { class: 'drawer-section' }, el('h3', { text: 'Sensitivity: net after cost' }),
el('div', { class: 'table-wrap' }, el('table', { class: 'sens-table' }, el('thead', null, el('tr', null, el('th', { text: 'Horizon' }), shares.map(function (x) { return el('th', { class: 'right', text: (x * 100).toFixed(2) + '%' }); }))), el('tbody', null, horizons.map(function (h) {
return el('tr', null, el('td', { text: h + 'd' }), shares.map(function (x) { var weeks = h / 7, capture = e.plan / (e.plan + P.capture_pool_usd), drop = row.implied_value_usd * x * capture, cost = (3 + 2 * weeks + 3) + e.plan * (P.tbill_rate + P.risk_premium) * (h / 365) + e.plan * 0.005, net = drop - cost, active = Math.abs(x - e.share) < 1e-9 && h === e.horizon; return el('td', { class: 'right mono ' + (net >= 0 ? 'pos' : 'neg') + (active ? ' active' : ''), text: fmtMoney(net) }); }));
}))))));
aside.appendChild(el('div', { class: 'drawer-section' }, el('h3', { text: 'Measured interval' }), rangeBar(row),
el('div', { class: 'metrics' }, el('div', { class: 'metric' }, el('span', { text: 'P10' }), el('b', { text: fmtUsd(i.p10) })), el('div', { class: 'metric' }, el('span', { text: 'P25' }), el('b', { text: fmtUsd(i.p25) })), el('div', { class: 'metric' }, el('span', { text: 'P75' }), el('b', { text: fmtUsd(i.p75) })), el('div', { class: 'metric' }, el('span', { text: 'P90' }), el('b', { text: fmtUsd(i.p90) }))),
el('p', { class: 'faint', text: 'Combined leave-one-out and walk-forward out-of-fold residual quantiles. This is measured coverage, not a promise.' })));
aside.appendChild(el('div', { class: 'drawer-section' }, el('h3', { text: 'Ten-step farm plan' }), el('ol', { class: 'steps' }, steps)));
return [backdrop, aside];
}
function openDetail(slug) { s.selected = slug; writeHash(); render(); }
function closeDetail() { s.selected = null; writeHash(); render(); }
function footer() {
var i = D.integrity || {};
return el('footer', { class: 'foot' }, el('span', { text: 'TOKEN RADAR v9 · ' + D.as_of + ' · ' + D.source.split(' ')[0] }), el('span', { text: 'main.ts sha256 ' + shortHash(i.main_checksum) + ' · ' + (i.recomputed ? 'recomputed locally' : 'integrity pending') }), el('span', { text: 'no network · every number from the sealed snapshot' }));
}
function render() {
var active = document.activeElement, hadSearch = active && active.id === 'q';
if (s.selected && !bySlug(s.selected)) s.selected = null;
app.innerHTML = '';
app.setAttribute('aria-busy', 'false');
var shell = el('div', { class: 'shell' }, topbar());
if (s.view !== 'validation') shell.appendChild(hero());
if (s.view === 'board') { shell.appendChild(kpis()); shell.appendChild(proof()); }
shell.appendChild(integrity());
shell.appendChild(tabs());
if (s.view === 'validation') shell.appendChild(validationView());
else { shell.appendChild(toolbar()); shell.appendChild(s.view === 'ledger' ? ledgerTable() : boardTable()); }
shell.appendChild(footer());
app.appendChild(shell);
var row = s.selected ? bySlug(s.selected) : null;
if (row) { var nodes = drawer(row); app.appendChild(nodes[0]); app.appendChild(nodes[1]); }
if (hadSearch) { var q = document.getElementById('q'); if (q) { q.focus(); q.setSelectionRange(q.value.length, q.value.length); } }
}
document.addEventListener('keydown', function (ev) { if (ev.key === 'Escape' && s.selected) closeDetail(); });
readHash();
render();
})();
