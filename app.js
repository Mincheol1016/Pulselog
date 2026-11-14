import { supabase, requireLogin, txColl, accColl, catColl, setColl } from './supabase.js';

const $ = s => document.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const pad = n => String(n).padStart(2, '0');
const iso = (y, m, d) => `${y}-${pad(m + 1)}-${pad(d)}`;

const ls = {
  get(k) { try { return localStorage.getItem(k); } catch { return null; } },
  set(k, v) { try { localStorage.setItem(k, v); } catch {} }
};

const loadLocal = k => {
  try {
    const a = JSON.parse(ls.get(k) || '[]');
    return Array.isArray(a) ? a : [];
  } catch {
    return [];
  }
};

const loadObj = k => {
  try {
    const o = JSON.parse(ls.get(k) || '{}');
    return o && typeof o === 'object' && !Array.isArray(o) ? o : {};
  } catch {
    return {};
  }
};

const THEMES = ['system', 'light', 'dark'];
let theme = THEMES.includes(ls.get('theme')) ? ls.get('theme') : 'system';
const applyTheme = () => {
  if (theme === 'system') document.documentElement.removeAttribute('data-theme');
  else document.documentElement.dataset.theme = theme;
};
applyTheme();

// Strict number parsing & entry validation
const num = s => {
  const t = String(s).trim().replace(/,/g, '');
  return t === '' ? NaN : Number(t);
};
const okTx = t => /^\d{4}-\d{2}-\d{2}$/.test(t.date) && (t.type === 'income' || t.type === 'expense') && Number.isFinite(+t.amount);

// Extract #hashtags from note text
const extractTags = note => {
  if (!note) return [];
  const matches = String(note).match(/#[a-zA-Z0-9_\uAC00-\uD7A3-]+/g) || [];
  return [...new Set(matches.map(t => t.toLowerCase()))];
};
const stripTags = note => String(note || '').replace(/#[a-zA-Z0-9_\uAC00-\uD7A3-]+/g, '').replace(/\s{2,}/g, ' ').trim();

const CATS = {
  expense: ['Food', 'Transport', 'Shopping', 'Tech', 'Personal', 'Bills', 'Health', 'Fun'],
  income: ['Salary', 'Allowance']
};
const COL = {
  Tech: 1, Allowance: 1, Food: 2, Health: 3, Salary: 3,
  Shopping: 4, Transport: 5, Bills: 6, Other: 7, Personal: 8, Fun: 9
};
const colOf = n => COL[n] || 1 + [...n].reduce((h, ch) => (h * 31 + ch.charCodeAt(0)) % 997, 7) % 8;
const CUR = ['KRW', 'USD', 'EUR', 'JPY'];
const now = new Date();

let cur = CUR.includes(ls.get('cur')) ? ls.get('cur') : 'KRW';
let page = 'dash', sub = 'daily', y = now.getFullYear(), m = now.getMonth(), sel = now.getDate();

const D = {
  tx: loadLocal('tx').filter(okTx),
  acc: loadLocal('acc'),
  cat: loadLocal('cat')
};
const R = { tx: null, acc: null, cat: null, set: null };

let ed = null, ea = null, armed = false, me = null, adding = false;
let bud = Number(ls.get('bud')) > 0 ? Number(ls.get('bud')) : 0;
let catBuds = loadObj('catBuds');
let fq = '', ftype = 'all', fcat = 'all', fscope = 'month', ftag = '';
let backupNotice = '';

const money = n => new Intl.NumberFormat('en-US', { style: 'currency', currency: cur }).format(n);
const short = n => new Intl.NumberFormat('en-US', { notation: 'compact', maximumFractionDigits: 1 }).format(n);
const isNow = () => y === now.getFullYear() && m === now.getMonth();
const sum = (l, t) => l.filter(x => x.type === t).reduce((a, x) => a + (+x.amount || 0), 0);
const kscale = () => cur === 'KRW' ? 1 : cur === 'JPY' ? 0.1 : 0.001;

function sample() {
  const k = kscale(), d = now.getDate();
  return [
    [0, 'expense', 'Food', 8500, 'Lunch with team #work #reimbursable'],
    [0, 'expense', 'Transport', 1500, 'Subway #work'],
    [1, 'expense', 'Food', 4800, 'Coffee #personal'],
    [2, 'expense', 'Shopping', 32000, 'Shirt #personal'],
    [2, 'expense', 'Tech', 45000, 'Phone case #personal'],
    [3, 'income', 'Allowance', 50000, 'From mom'],
    [4, 'expense', 'Bills', 55000, 'Phone plan #recurring'],
    [5, 'expense', 'Fun', 14000, 'Movie #personal'],
    [6, 'expense', 'Health', 12000, 'Pharmacy #personal'],
    [7, 'expense', 'Personal', 18000, 'Haircut #personal'],
    [8, 'income', 'Salary', 1800000, 'Part-time #work']
  ].map(([o, type, cat, a, note]) => ({
    type,
    cat,
    note,
    amount: a * k,
    date: iso(now.getFullYear(), now.getMonth(), Math.max(1, d - o))
  }));
}

const sampleAcc = () => {
  const k = kscale();
  return [
    { name: 'Cash', kind: 'asset', opening: 150000 * k },
    { name: 'Bank account', kind: 'asset', opening: 2400000 * k },
    { name: 'Savings', kind: 'asset', opening: 5000000 * k },
    { name: 'Credit card', kind: 'liability', opening: 380000 * k }
  ];
};

const all = () => D.tx.length ? D.tx : sample();
const accounts = () => D.acc.length ? D.acc : sampleAcc();
const monthList = () => all().filter(t => (t.date || '').startsWith(`${y}-${pad(m + 1)}`));
const filtering = () => fq.trim() !== '' || ftype !== 'all' || fcat !== 'all' || fscope === 'all' || ftag !== '';

function txList() {
  let L = fscope === 'all' ? all() : monthList();
  const q = fq.trim().toLowerCase();
  if (ftype !== 'all') L = L.filter(t => t.type === ftype);
  if (fcat !== 'all') L = L.filter(t => t.cat === fcat);
  if (ftag) L = L.filter(t => extractTags(t.note).includes(ftag));
  if (q) L = L.filter(t => `${t.cat} ${t.note || ''} ${t.amount}`.toLowerCase().includes(q));
  return L;
}

const bal = a => {
  if (!a.id) return a.opening;
  const L = D.tx.filter(t => t.acct === a.id), i = sum(L, 'income'), e = sum(L, 'expense');
  return a.kind === 'asset' ? a.opening + i - e : a.opening + e - i;
};
const valued = () => accounts().map(a => ({ ...a, v: bal(a) }));

const rowHtml = t => {
  const tag = t.id ? `button type="button" data-id="${esc(t.id)}"` : 'div';
  const tags = extractTags(t.note);
  const cleanNote = stripTags(t.note);
  const tagsHtml = tags.length
    ? `<span class="tags">${tags.map(tg => `<span class="tag" data-filtertag="${esc(tg)}">${esc(tg)}</span>`).join('')}</span>`
    : '';
  return `<${tag} class="row">
    <i class="dot" style="background:var(--c${colOf(t.cat)})"></i>
    <span class="what">
      <b>${esc(t.cat)}</b>
      ${cleanNote ? `<small>${esc(cleanNote)}</small>` : ''}
      ${tagsHtml}
    </span>
    <span class="amt ${t.type === 'income' ? 'inc' : 'exp'}">${t.type === 'income' ? '+' : '−'}${money(t.amount)}</span>
  </${t.id ? 'button' : 'div'}>`;
};

const accRow = a => {
  const tag = a.id ? `button type="button" data-aid="${esc(a.id)}"` : 'div';
  return `<${tag} class="row">
    <i class="dot" style="background:var(--c${a.kind === 'asset' ? 3 : 2})"></i>
    <span class="what"><b>${esc(a.name)}</b><small>${a.kind === 'asset' ? 'Asset' : 'Liability'}</small></span>
    <span class="amt ${a.kind === 'asset' ? '' : 'exp'}">${money(a.v)}</span>
  </${a.id ? 'button' : 'div'}>`;
};

function daily(list) {
  if (!list.length) {
    return filtering()
      ? '<p class="empty">No entries match these filters.</p>'
      : '<p class="empty">No entries this month. Tap Add entry to log one.</p>';
  }
  return [...new Set(list.map(t => t.date))].sort().reverse().map(d => {
    const L = list.filter(t => t.date === d), i = sum(L, 'income'), e = sum(L, 'expense');
    const dt = new Date(+d.slice(0, 4), +d.slice(5, 7) - 1, +d.slice(8))
      .toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' });
    return `<section>
      <div class="dh"><span>${dt}</span><span>${i ? `<em class="inc">+${money(i)}</em>` : ''}${e ? `<em class="exp">−${money(e)}</em>` : ''}</span></div>
      <div class="card">${L.map(rowHtml).join('')}</div>
    </section>`;
  }).join('');
}

function calendar(list) {
  const lead = new Date(y, m, 1).getDay(), n = new Date(y, m + 1, 0).getDate(), by = {};
  list.forEach(t => {
    const d = +t.date.slice(8);
    (by[d] ??= { i: 0, e: 0 })[t.type === 'income' ? 'i' : 'e'] += +t.amount || 0;
  });
  let h = '<div class="wk">' + ['S', 'M', 'T', 'W', 'T', 'F', 'S'].map(c => `<span>${c}</span>`).join('') + '</div><div class="cal">' + '<span></span>'.repeat(lead);
  for (let d = 1; d <= n; d++) {
    const o = by[d] || {};
    h += `<button type="button" class="cell${d === sel ? ' sel' : ''}${isNow() && d === now.getDate() ? ' today' : ''}" data-day="${d}">
      <span class="n">${d}</span>
      ${o.i ? `<span class="inc">${short(o.i)}</span>` : ''}
      ${o.e ? `<span class="exp">${short(o.e)}</span>` : ''}
    </button>`;
  }
  const L = list.filter(t => +t.date.slice(8) === sel);
  const label = new Date(y, m, sel).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' });
  return h + `</div><div class="dh"><span>${label}</span></div>` + (L.length ? `<div class="card">${L.map(rowHtml).join('')}</div>` : '<p class="empty">Nothing logged on this day.</p>');
}

const nice = v => {
  if (!(v > 0)) return 1;
  const p = 10 ** Math.floor(Math.log10(v));
  return [1, 2, 2.5, 5, 10].map(f => f * p).find(c => c >= v);
};

function plot(groups, max) {
  const gl = [0, 0.5, 1].map(f => `<div class="gl" style="top:${(1 - f) * 100}%"><span>${short(max * f)}</span></div>`).join('');
  const cols = groups.map(g =>
    `<button type="button" class="col" data-tip="${esc(g.tip)}" aria-label="${esc(g.tip.replace(/\n/g, ', '))}">` +
    g.vals.map(a => `<i class="mk" style="height:${a.v ? Math.max(a.v / max * 100, 1.5) : 0}%;background:${a.c}"></i>`).join('') +
    (g.x ? `<span class="xl">${esc(g.x)}</span>` : '') +
    '</button>'
  ).join('');
  return `<div class="plot">${gl}<div class="cols">${cols}</div><div class="tip" hidden></div></div>`;
}

function donut(list) {
  const by = {};
  list.filter(t => t.type === 'expense').forEach(t => by[t.cat] = (by[t.cat] || 0) + (+t.amount || 0));
  const tot = Object.values(by).reduce((a, b) => a + b, 0);
  if (!tot) return '<p class="empty">No spending this month.</p>';
  const ent = Object.entries(by).sort((a, b) => b[1] - a[1]), R = 60, C = 2 * Math.PI * R, gap = ent.length > 1 ? 2 : 0;
  let off = 0;
  const arcs = ent.map(([c, v]) => {
    const len = v / tot * C, d = Math.max(len - gap, 0.5);
    const s = `<circle cx="80" cy="80" r="${R}" fill="none" stroke="var(--c${colOf(c)})" stroke-width="22" stroke-dasharray="${d} ${C - d}" stroke-dashoffset="${-off}" transform="rotate(-90 80 80)"><title>${esc(c)}: ${money(v)}, ${Math.round(v / tot * 100)}%</title></circle>`;
    off += len;
    return s;
  }).join('');
  return `<svg class="donut" viewBox="0 0 160 160" role="img" aria-label="Spending by category">${arcs}
    <text class="dl" x="80" y="76" text-anchor="middle">Spent</text>
    <text class="dv" x="80" y="98" text-anchor="middle">${short(tot)}</text>
  </svg>` + ent.map(([c, v]) => `<div class="lg"><i class="dot" style="background:var(--c${colOf(c)})"></i><span>${esc(c)}</span><span>${money(v)}</span><b>${Math.round(v / tot * 100)}%</b></div>`).join('');
}

function budgetCard(list, spent, n) {
  const activeCatCaps = Object.entries(catBuds).filter(([, cap]) => Number(cap) > 0);
  if (!bud && !activeCatCaps.length) {
    return `<section class="chart">
      <h3>Monthly budgets</h3>
      <p class="bsub">Set an overall monthly cap or category limits to track spending pace.</p>
      <button type="button" class="wide slim" id="setbud">Set budgets</button>
    </section>`;
  }

  let overallHtml = '';
  if (bud > 0) {
    const p = spent / bud, left = bud - spent, pct = Math.round(p * 100), st = p >= 1 ? 'over' : p >= 0.8 ? 'warn' : 'ok';
    const days = isNow() ? n - now.getDate() + 1 : 0;
    const label = st === 'over' ? `Over budget by ${money(-left)}` : st === 'warn' ? `Close to the limit · ${money(left)} left` : `${money(left)} left`;
    const pace = st !== 'over' && days > 0 ? `About ${money(left / days)} a day for the next ${days} ${days === 1 ? 'day' : 'days'}` : '';
    overallHtml = `<div class="bnum"><b>${money(spent)}</b><small>of ${money(bud)}</small><span class="pct">${pct}%</span></div>
      <div class="bar" role="progressbar" aria-label="Budget used" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${Math.min(pct, 100)}">
        <span class="f-${st}" style="width:${Math.min(p, 1) * 100}%"></span><i class="tick"></i>
      </div>
      <div class="bstat ${st}">${label}</div>${pace ? `<small>${pace}</small>` : ''}`;
  }

  let catHtml = '';
  if (activeCatCaps.length) {
    const catSpent = {};
    list.filter(t => t.type === 'expense').forEach(t => catSpent[t.cat] = (catSpent[t.cat] || 0) + (+t.amount || 0));
    catHtml = `<div class="cbud-list" ${!bud ? 'style="border-top:0;margin-top:6px;padding-top:0"' : ''}>` +
      activeCatCaps.map(([cat, cap]) => {
        const s = catSpent[cat] || 0, ratio = s / cap, st = ratio >= 1 ? 'over' : ratio >= 0.8 ? 'warn' : 'ok';
        return `<div class="cbud-row">
          <div class="cbud-top">
            <span><i class="dot" style="background:var(--c${colOf(cat)})"></i>${esc(cat)}</span>
            <small class="${st === 'over' ? 'exp' : ''}">${money(s)} / ${money(cap)}</small>
          </div>
          <div class="cbar"><span class="f-${st}" style="width:${Math.min(ratio, 1) * 100}%"></span></div>
        </div>`;
      }).join('') + `</div>`;
  }

  return `<section class="chart">
    <div class="dh2"><h3>Monthly budgets</h3><button type="button" class="link" id="setbud">Edit</button></div>
    ${overallHtml}${catHtml}
  </section>`;
}

function txPage() {
  const L = txList(), sb = fscope === 'all' ? 'daily' : sub, i = sum(L, 'income'), e = sum(L, 'expense');
  const line = filtering()
    ? `<div class="dh"><span>${L.length} ${L.length === 1 ? 'entry' : 'entries'}</span><span>${i ? `<em class="inc">+${money(i)}</em>` : ''}${e ? `<em class="exp">−${money(e)}</em>` : ''}</span></div>`
    : '';
  return line + (sb === 'cal' ? calendar(L) : daily(L));
}

let catKey = '', tagKey = '';
function syncFilters() {
  const cats = [...new Set(all().map(t => t.cat))].sort();
  if (fcat !== 'all' && !cats.includes(fcat)) fcat = 'all';
  const key = cats.join('|');
  if (key !== catKey) {
    catKey = key;
    $('#fcat').innerHTML = '<option value="all">All categories</option>' + cats.map(c => `<option value="${esc(c)}">${esc(c)}</option>`).join('');
  }
  $('#fcat').value = fcat;
  $('#ftype').value = ftype;
  $('#fscope').value = fscope;

  const allTags = [...new Set(all().flatMap(t => extractTags(t.note)))].sort();
  if (ftag && !allTags.includes(ftag)) ftag = '';
  const tKey = allTags.join('|') + '::' + ftag;
  if (tKey !== tagKey) {
    tagKey = tKey;
    const bar = $('#ftagbar');
    if (allTags.length) {
      bar.hidden = false;
      bar.innerHTML = allTags.map(tg => `<button type="button" class="tagchip" data-tag="${esc(tg)}" aria-pressed="${tg === ftag}">${esc(tg)}</button>`).join('');
    } else {
      bar.hidden = true;
      bar.innerHTML = '';
    }
  }
  $('#fclr').hidden = !filtering();
}

function dash(list) {
  const n = new Date(y, m + 1, 0).getDate(), spent = sum(list, 'expense'), by = Array(n + 1).fill(0);
  list.filter(t => t.type === 'expense').forEach(t => by[+t.date.slice(8)] += +t.amount || 0);
  const mon = new Date(y, m, 1).toLocaleDateString('en-US', { month: 'long' });

  const pk = new Date(y, m - 1, 1), pkey = `${pk.getFullYear()}-${pad(pk.getMonth() + 1)}`, cut = isNow() ? now.getDate() : 31;
  const prev = sum(all().filter(t => (t.date || '').startsWith(pkey) && +t.date.slice(8) <= cut), 'expense');
  const pn = pk.toLocaleDateString('en-US', { month: 'long' });
  let dl = `No spending in ${pn} to compare`, cls = '';
  if (prev) {
    const p = Math.round((spent - prev) / prev * 100);
    dl = `${p > 0 ? '↑ ' : p < 0 ? '↓ ' : ''}${Math.abs(p)}% vs ${isNow() ? 'the same days in ' : ''}${pn}`;
    cls = p > 0 ? 'exp' : p < 0 ? 'inc' : '';
  }
  const big = list.filter(t => t.type === 'expense').sort((a, b) => b.amount - a.amount)[0];
  const avg = spent / (isNow() ? now.getDate() : n);

  const daysPlot = plot(by.slice(1).map((v, i) => ({
    x: i === 0 || (i + 1) % 5 === 0 ? String(i + 1) : '',
    tip: `${new Date(y, m, i + 1).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' })}\n${v ? money(v) + ' spent' : 'No spending'}`,
    vals: [{ v, c: 'var(--c1)' }]
  })), nice(Math.max(...by)));

  const months = [5, 4, 3, 2, 1, 0].map(i => {
    const d = new Date(y, m - i, 1), L = all().filter(t => (t.date || '').startsWith(`${d.getFullYear()}-${pad(d.getMonth() + 1)}`));
    return { d, s: sum(L, 'expense'), i: sum(L, 'income') };
  });
  const monthsPlot = plot(months.map(o => ({
    x: o.d.toLocaleDateString('en-US', { month: 'short' }),
    tip: `${o.d.toLocaleDateString('en-US', { month: 'long', year: 'numeric' })}\nSpent ${money(o.s)}\nIncome ${money(o.i)}`,
    vals: [{ v: o.s, c: 'var(--c1)' }, { v: o.i, c: 'var(--c3)' }]
  })), nice(Math.max(...months.map(o => Math.max(o.s, o.i)))));

  return `<section class="hero"><small>Spent in ${mon}</small><div class="big">${money(spent)}</div><div class="delta ${cls}">${dl}</div></section>
  ${budgetCard(list, spent, n)}
  <section class="chart"><h3>Where it went in ${mon}</h3>${donut(list)}</section>
  <div class="tiles">
    <div class="tile"><small>Daily average</small><b>${money(avg)}</b></div>
    <div class="tile"><small>Biggest expense</small><b>${big ? money(big.amount) : 'None yet'}</b>${big ? `<small>${esc(big.cat)}${stripTags(big.note) ? ' · ' + esc(stripTags(big.note)) : ''}</small>` : ''}</div>
  </div>
  <section class="chart"><h3>Spending by day</h3>${daysPlot}</section>
  <section class="chart"><h3>Last 6 months</h3>
    <div class="legend"><span><i style="background:var(--c1)"></i>Spent</span><span><i style="background:var(--c3)"></i>Income</span></div>${monthsPlot}</section>`;
}

function report() {
  const V = valued(), as = V.filter(a => a.kind === 'asset'), li = V.filter(a => a.kind === 'liability');
  const ta = as.reduce((s, a) => s + a.v, 0), tl = li.reduce((s, a) => s + a.v, 0);
  const sec = (t, arr, tot, c) => `<div class="dh"><span>${t}</span><span class="${c}">${money(tot)}</span></div>` +
    (arr.length ? `<div class="card">${arr.map(accRow).join('')}</div>` : '<p class="empty">None yet.</p>');
  return (D.acc.length ? '' : '<p class="note">These are sample accounts. Add your first account and they go away.</p>') +
    `<section class="hero"><small>Net worth</small><div class="big">${money(ta - tl)}</div><div class="delta">Assets minus liabilities</div></section>
    <div class="tiles"><div class="tile"><small>Assets</small><b class="inc">${money(ta)}</b></div><div class="tile"><small>Liabilities</small><b class="exp">${money(tl)}</b></div></div>` +
    sec('Assets', as, ta, 'inc') + sec('Liabilities', li, tl, 'exp') + '<button type="button" class="wide" id="addacc">+ Add account</button>';
}

function profile() {
  const V = D.acc.length ? valued() : [];
  return `<section class="hero prof">${me?.avatarUrl ? `<img class="av" alt="" src="${esc(me.avatarUrl)}">` : '<span class="av"></span>'}
    <div><b>${esc(me?.name || 'You')}</b><small>${R.tx ? 'Saved to your account' : 'Saved in this browser only'}</small></div></section>
    <div class="dh"><span>Your accounts</span><button type="button" class="link" data-page="report">Net worth report</button></div>` +
    (V.length ? `<div class="card">${V.map(accRow).join('')}</div>` : '<p class="empty">No accounts yet.</p>') +
    `<button type="button" class="wide" id="addacc">+ Add account</button>
    <div class="dh"><span>Settings &amp; Data</span></div>
    <div class="card pad">
      <label class="f" for="cur">Currency<select id="cur" class="sel">${CUR.map(c => `<option${c === cur ? ' selected' : ''}>${c}</option>`).join('')}</select></label>
      <label class="f" for="theme" style="margin-top:12px">Theme<select id="theme" class="sel">${THEMES.map(t => `<option value="${t}"${t === theme ? ' selected' : ''}>${t[0].toUpperCase() + t.slice(1)}</option>`).join('')}</select></label>
      <div class="data-btns">
        <button type="button" id="exp-csv">Export CSV</button>
        <button type="button" id="exp-json">Backup JSON</button>
      </div>
      <button type="button" class="data-full" id="imp-json">Restore from JSON backup</button>
      <input type="file" id="imp-file" accept=".json,application/json" hidden>
      ${backupNotice ? `<p class="backup-msg" role="status">${esc(backupNotice)}</p>` : ''}
    </div>` + (R.tx ? '<button type="button" class="wide" id="signout">Sign out</button>' : '');
}

function render() {
  const list = monthList(), i = sum(list, 'income'), e = sum(list, 'expense'), monthPage = page === 'dash' || page === 'tx';
  syncFilters();
  const allScope = page === 'tx' && fscope === 'all';
  $('#mnav').hidden = $('#tot').hidden = allScope || !monthPage;
  $('#addwrap').hidden = !monthPage;
  $('#ptitle').hidden = monthPage && !allScope;
  $('#subtabs').hidden = page !== 'tx' || allScope;
  $('#filters').hidden = page !== 'tx';
  $('#ptitle').textContent = allScope ? 'All months' : ({ report: 'Report', profile: 'Profile' }[page] || '');
  $('#month').textContent = new Date(y, m, 1).toLocaleDateString('en-US', { month: 'long', year: 'numeric' });
  $('#inc').textContent = money(i);
  $('#exp').textContent = money(e);
  $('#bal').textContent = money(i - e);
  document.querySelectorAll('nav [data-page]').forEach(b => b.dataset.page === page ? b.setAttribute('aria-current', 'page') : b.removeAttribute('aria-current'));
  document.querySelectorAll('[data-sub]').forEach(b => b.setAttribute('aria-selected', b.dataset.sub === sub));
  const note = monthPage && !D.tx.length ? '<p class="note">These are sample entries. Add your first entry and they go away.</p>' : '';
  $('#view').innerHTML = note + ({ dash: () => dash(list), tx: txPage, report, profile })[page]();
}

// Storage persistence
async function put(k, t) {
  const { id, ...body } = t;
  if (R[k]) {
    try { await (id ? R[k].doc(id) : R[k].doc()).set(body); } catch { return false; }
  } else {
    D[k] = id ? D[k].map(x => x.id === id ? { id, ...body } : x) : [...D[k], { id: 'l' + Date.now() + Math.random().toString(36).slice(2, 5), ...body }];
    ls.set(k, JSON.stringify(D[k]));
  }
  render();
  return true;
}

async function del(k, id) {
  if (R[k]) {
    try { await R[k].doc(id).delete(); } catch { return false; }
  } else {
    D[k] = D[k].filter(x => x.id !== id);
    ls.set(k, JSON.stringify(D[k]));
  }
  render();
  return true;
}

function paintSheet() {
  $('#sheet-title').textContent = ed.id ? 'Edit entry' : 'New entry';
  document.querySelectorAll('[data-type]').forEach(b => b.setAttribute('aria-pressed', b.dataset.type === ed.type));
  const mine = D.cat.filter(c => c.type === ed.type), list = [...new Set([...CATS[ed.type], ...mine.map(c => c.name), ed.cat])];
  $('#chips').innerHTML = list.map(c => `<button type="button" class="chip" data-cat="${esc(c)}" aria-pressed="${c === ed.cat}"><i class="dot" style="background:var(--c${colOf(c)})"></i>${esc(c)}</button>`).join('') +
    '<button type="button" class="chip" id="catadd" aria-expanded="' + adding + '">+ Add</button>' +
    (adding ? '<div class="addcat"><input id="newcat" maxlength="20" placeholder="New category name" autocomplete="off"><button type="button" class="go" id="catok">Add</button></div>' : '') +
    (mine.some(c => c.name === ed.cat) ? `<button type="button" class="link" id="catrm">Remove “${esc(ed.cat)}” from the list</button>` : '');
  $('#del').hidden = !ed.id;
  $('#del').textContent = 'Delete';
  armed = false;
}

function openSheet(t) {
  const d = page === 'tx' && sub === 'cal' ? sel : isNow() ? now.getDate() : 1;
  ed = t ? { ...t } : { type: 'expense', cat: 'Food', date: iso(y, m, d) };
  adding = false;
  $('#amt').value = t ? t.amount : '';
  $('#date').value = ed.date;
  $('#note').value = t?.note || '';
  $('#err').textContent = '';
  $('#acct').innerHTML = '<option value="">None</option>' + D.acc.map(a => `<option value="${esc(a.id)}">${esc(a.name)}</option>`).join('');
  $('#acct').value = t?.acct || '';
  $('#acctf').hidden = !D.acc.length;
  paintSheet();
  $('#sheet').hidden = false;
  $('#amt').focus();
}
const closeSheet = () => { $('#sheet').hidden = true; ed = null; };

function paintA() {
  $('#asheet-title').textContent = ea.id ? 'Edit account' : 'New account';
  document.querySelectorAll('[data-kind]').forEach(b => b.setAttribute('aria-pressed', b.dataset.kind === ea.kind));
  $('#adel').hidden = !ea.id;
  $('#adel').textContent = 'Delete';
  armed = false;
}

function openA(a) {
  ea = a ? { ...a } : { kind: 'asset' };
  $('#aname').value = a?.name || '';
  $('#aopen').value = a ? a.opening : '';
  $('#aerr').textContent = '';
  paintA();
  $('#asheet').hidden = false;
  $('#aname').focus();
}
const closeA = () => { $('#asheet').hidden = true; ea = null; };

function openB() {
  $('#bamt').value = bud || '';
  $('#berr').textContent = '';
  const hasAny = bud > 0 || Object.values(catBuds).some(v => Number(v) > 0);
  $('#bdel').hidden = !hasAny;

  const expCats = [...new Set([...CATS.expense, ...D.cat.filter(c => c.type === 'expense').map(c => c.name)])];
  $('#bcatlist').innerHTML = expCats.map(c => `
    <div class="bcat-item">
      <span><i class="dot" style="background:var(--c${colOf(c)})"></i>${esc(c)}</span>
      <input type="text" inputmode="decimal" data-bcat="${esc(c)}" placeholder="No limit" value="${catBuds[c] ? esc(catBuds[c]) : ''}">
    </div>
  `).join('');

  $('#bsheet').hidden = false;
  $('#bamt').focus();
}
const closeB = () => { $('#bsheet').hidden = true; };

async function saveBud(v, newCatBuds) {
  if (R.set) {
    try {
      if (v > 0) await R.set.doc('budget').set({ amount: v });
      else await R.set.doc('budget').delete();
      await R.set.doc('catBudgets').set(newCatBuds);
    } catch { return false; }
  } else {
    ls.set('bud', v > 0 ? String(v) : '');
    ls.set('catBuds', JSON.stringify(newCatBuds));
  }
  bud = v;
  catBuds = newCatBuds;
  render();
  return true;
}

// Export & Backup Helpers
function downloadFile(filename, content, mime) {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function exportCSV() {
  const rows = D.tx.length ? D.tx : all();
  const accMap = Object.fromEntries(accounts().map(a => [a.id, a.name]));
  const header = ['Date', 'Type', 'Category', 'Amount', 'Currency', 'Account', 'Tags', 'Note'];
  const csvRows = [header.join(',')];
  rows.forEach(t => {
    const tags = extractTags(t.note).join(' ');
    const clean = stripTags(t.note);
    const cols = [
      t.date,
      t.type,
      `"${String(t.cat || '').replace(/"/g, '""')}"`,
      t.amount,
      cur,
      `"${String(accMap[t.acct] || '').replace(/"/g, '""')}"`,
      `"${tags}"`,
      `"${clean.replace(/"/g, '""')}"`
    ];
    csvRows.push(cols.join(','));
  });
  const stamp = iso(now.getFullYear(), now.getMonth(), now.getDate());
  downloadFile(`daily-spend-log-${stamp}.csv`, '\uFEFF' + csvRows.join('\n'), 'text/csv;charset=utf-8;');
  backupNotice = `Exported ${rows.length} entries to CSV.`;
  render();
}

function exportJSON() {
  const payload = {
    app: 'Daily Spend Log',
    version: 3,
    exportedAt: new Date().toISOString(),
    currency: cur,
    budget: bud,
    categoryBudgets: catBuds,
    transactions: D.tx,
    accounts: D.acc,
    categories: D.cat
  };
  const stamp = iso(now.getFullYear(), now.getMonth(), now.getDate());
  downloadFile(`daily-spend-backup-${stamp}.json`, JSON.stringify(payload, null, 2), 'application/json');
  backupNotice = 'Full JSON backup downloaded.';
  render();
}

async function restoreJSON(file) {
  try {
    const text = await file.text();
    const data = JSON.parse(text);
    if (!data || !Array.isArray(data.transactions)) {
      backupNotice = 'Invalid backup file format.';
      render();
      return;
    }
    const validTx = data.transactions.filter(okTx);
    const validAcc = Array.isArray(data.accounts) ? data.accounts : [];
    const validCat = Array.isArray(data.categories) ? data.categories : [];

    if (CUR.includes(data.currency)) {
      cur = data.currency;
      ls.set('cur', cur);
    }
    const newBud = Number(data.budget) > 0 ? Number(data.budget) : 0;
    const newCatBuds = data.categoryBudgets && typeof data.categoryBudgets === 'object' ? data.categoryBudgets : {};

    if (R.tx) {
      // Old local ids are meaningless in the database, so map each old account id to its new one.
      const idMap = {};
      for (const a of validAcc) {
        const before = new Set(D.acc.map(x => x.id));
        await put('acc', { ...a, id: undefined });
        const added = D.acc.find(x => !before.has(x.id));
        if (a.id && added) idMap[a.id] = added.id;
      }
      for (const c of validCat) await put('cat', { ...c, id: undefined });
      for (const t of validTx) await put('tx', { ...t, id: undefined, acct: idMap[t.acct] });
      await saveBud(newBud, newCatBuds);
    } else {
      D.tx = validTx.map((t, idx) => ({ id: t.id || 'l' + Date.now() + idx, ...t }));
      D.acc = validAcc.map((a, idx) => ({ id: a.id || 'a' + Date.now() + idx, ...a }));
      D.cat = validCat.map((c, idx) => ({ id: c.id || 'c' + Date.now() + idx, ...c }));
      ls.set('tx', JSON.stringify(D.tx));
      ls.set('acc', JSON.stringify(D.acc));
      ls.set('cat', JSON.stringify(D.cat));
      await saveBud(newBud, newCatBuds);
    }
    backupNotice = `Restored ${validTx.length} entries and ${validAcc.length} accounts.`;
    render();
  } catch {
    backupNotice = 'Could not read JSON backup file.';
    render();
  }
}

function go(n) {
  m += n;
  if (m < 0) { m = 11; y--; }
  if (m > 11) { m = 0; y++; }
  sel = isNow() ? now.getDate() : 1;
  render();
}

document.addEventListener('click', async ev => {
  const tagBadge = ev.target.closest('[data-filtertag]');
  if (tagBadge) {
    ev.stopPropagation();
    const clickedTag = tagBadge.dataset.filtertag;
    ftag = ftag === clickedTag ? '' : clickedTag;
    page = 'tx';
    render();
    return;
  }

  if (ev.target.id === 'sheet') { closeSheet(); return; }
  if (ev.target.id === 'asheet') { closeA(); return; }
  if (ev.target.id === 'bsheet') { closeB(); return; }

  const b = ev.target.closest('button');
  if (!b) return;
  const d = b.dataset;

  if (d.go) go(+d.go);
  else if (d.page) { page = d.page; backupNotice = ''; render(); window.scrollTo(0, 0); }
  else if (d.sub) { sub = d.sub; render(); }
  else if (d.day) { sel = +d.day; render(); }
  else if (d.id) { const t = D.tx.find(x => x.id === d.id); if (t) openSheet(t); }
  else if (d.aid) { const a = D.acc.find(x => x.id === d.aid); if (a) openA(a); }
  else if (b.id === 'add') openSheet();
  else if (b.id === 'addacc') openA();
  else if (d.type) { ed.type = d.type; ed.cat = CATS[ed.type][0]; adding = false; paintSheet(); }
  else if (d.cat) { ed.cat = d.cat; paintSheet(); }
  else if (d.tag) { ftag = ftag === d.tag ? '' : d.tag; render(); }
  else if (d.addtag) {
    const inp = $('#note');
    const tagToAdd = d.addtag;
    const current = inp.value.trim();
    if (!current.toLowerCase().includes(tagToAdd)) {
      inp.value = (current ? current + ' ' + tagToAdd : tagToAdd).slice(0, 100);
    }
    inp.focus();
  }
  else if (b.id === 'catadd') { adding = !adding; paintSheet(); if (adding) $('#newcat').focus(); }
  else if (b.id === 'catok') await addCat();
  else if (b.id === 'catrm') {
    const c = D.cat.find(x => x.type === ed.type && x.name === ed.cat);
    if (c && await del('cat', c.id)) { ed.cat = CATS[ed.type][0]; paintSheet(); }
  }
  else if (d.kind) { ea.kind = d.kind; paintA(); }
  else if (b.id === 'cancel') closeSheet();
  else if (b.id === 'acancel') closeA();
  else if (b.id === 'setbud') openB();
  else if (b.id === 'bcancel') closeB();
  else if (b.id === 'exp-csv') exportCSV();
  else if (b.id === 'exp-json') exportJSON();
  else if (b.id === 'imp-json') $('#imp-file').click();
  else if (b.id === 'signout') { await supabase.auth.signOut(); location.reload(); }
  else if (b.id === 'bdel') {
    if (await saveBud(0, {})) closeB();
    else $('#berr').textContent = 'Could not save. Check your connection and try again.';
  }
  else if (b.id === 'bsave') {
    const rawOverall = $('#bamt').value.trim();
    const v = rawOverall === '' ? 0 : num(rawOverall);
    if (!Number.isFinite(v) || v < 0 || v >= 1e12) {
      $('#berr').textContent = 'Enter a valid overall limit (0 or greater).';
      $('#bamt').focus();
      return;
    }
    const nextCatBuds = {};
    let badCat = false;
    document.querySelectorAll('[data-bcat]').forEach(inp => {
      const valStr = inp.value.trim();
      if (valStr !== '') {
        const cv = num(valStr);
        if (!Number.isFinite(cv) || cv < 0 || cv >= 1e12) badCat = true;
        else if (cv > 0) nextCatBuds[inp.dataset.bcat] = Math.round(cv * 100) / 100;
      }
    });
    if (badCat) {
      $('#berr').textContent = 'Category limits must be valid positive numbers.';
      return;
    }
    if (await saveBud(Math.round(v * 100) / 100, nextCatBuds)) closeB();
    else $('#berr').textContent = 'Could not save. Check your connection and try again.';
  }
  else if (b.id === 'fclr') {
    fq = ''; ftype = 'all'; fcat = 'all'; fscope = 'month'; ftag = '';
    $('#q').value = '';
    render();
  }
  else if (b.id === 'del') {
    if (!armed) { armed = true; b.textContent = 'Tap again to delete'; return; }
    if (await del('tx', ed.id)) closeSheet();
  }
  else if (b.id === 'adel') {
    if (!armed) { armed = true; b.textContent = 'Tap again to delete'; return; }
    if (await del('acc', ea.id)) closeA();
  }
  else if (b.id === 'save') {
    const a = num($('#amt').value), date = $('#date').value;
    if (!Number.isFinite(a) || a <= 0 || a >= 1e12) {
      $('#err').textContent = 'Enter an amount greater than 0.';
      $('#amt').focus();
      return;
    }
    if (!date) { $('#err').textContent = 'Pick a date.'; return; }
    const t = {
      id: ed.id,
      type: ed.type,
      cat: ed.cat,
      amount: Math.round(a * 100) / 100,
      note: $('#note').value.trim().slice(0, 100),
      date
    };
    if ($('#acct').value) t.acct = $('#acct').value;
    if (await put('tx', t)) {
      y = +date.slice(0, 4);
      m = +date.slice(5, 7) - 1;
      sel = +date.slice(8);
      closeSheet();
      render();
    } else $('#err').textContent = 'Could not save. Check your connection and try again.';
  }
  else if (b.id === 'asave') {
    const name = $('#aname').value.trim(), raw = $('#aopen').value.trim(), o = raw === '' ? 0 : num(raw);
    if (!name) { $('#aerr').textContent = 'Give the account a name.'; $('#aname').focus(); return; }
    if (!Number.isFinite(o)) { $('#aerr').textContent = 'Starting balance must be a number.'; return; }
    if (await put('acc', { id: ea.id, name: name.slice(0, 40), kind: ea.kind, opening: Math.round(o * 100) / 100 })) closeA();
    else $('#aerr').textContent = 'Could not save. Check your connection and try again.';
  }
});

async function addCat() {
  const name = $('#newcat').value.trim().slice(0, 20);
  const taken = [...CATS[ed.type], ...D.cat.filter(c => c.type === ed.type).map(c => c.name)];
  if (!name) { $('#err').textContent = 'Type a category name.'; return; }
  if (taken.some(n => n.toLowerCase() === name.toLowerCase())) {
    $('#err').textContent = 'That category is already in the list.';
    return;
  }
  $('#err').textContent = '';
  if (await put('cat', { type: ed.type, name })) {
    ed.cat = name;
    adding = false;
    paintSheet();
  } else $('#err').textContent = 'Could not save. Check your connection and try again.';
}

document.addEventListener('keydown', e => {
  if (e.key === 'Enter' && e.target.id === 'newcat') { e.preventDefault(); addCat(); }
  if (e.key === 'Enter' && e.target.id === 'bamt') { e.preventDefault(); $('#bsave').click(); }
  if (e.key === 'Escape') {
    if (!$('#sheet').hidden) closeSheet();
    if (!$('#asheet').hidden) closeA();
    if (!$('#bsheet').hidden) closeB();
  }
});

$('#q').addEventListener('input', e => { fq = e.target.value; render(); });

document.addEventListener('change', e => {
  const id = e.target.id, v = e.target.value;
  if (id === 'cur') { cur = CUR.includes(v) ? v : 'KRW'; ls.set('cur', cur); render(); }
  else if (id === 'theme') { theme = THEMES.includes(v) ? v : 'system'; ls.set('theme', theme); applyTheme(); render(); }
  else if (id === 'ftype') { ftype = ['expense', 'income'].includes(v) ? v : 'all'; render(); }
  else if (id === 'fcat') { fcat = v; render(); }
  else if (id === 'fscope') { fscope = v === 'all' ? 'all' : 'month'; render(); }
  else if (id === 'imp-file' && e.target.files[0]) { restoreJSON(e.target.files[0]); e.target.value = ''; }
});

const showTip = c => {
  const p = c.closest('.plot'), t = p.querySelector('.tip');
  t.textContent = c.dataset.tip;
  t.hidden = false;
  t.style.left = Math.max(0, Math.min(c.offsetLeft + c.offsetWidth / 2 - t.offsetWidth / 2, p.clientWidth - t.offsetWidth)) + 'px';
};
const hideTips = () => document.querySelectorAll('.tip').forEach(t => t.hidden = true);
['pointerover', 'pointerdown', 'focusin'].forEach(e => $('#view').addEventListener(e, ev => { const c = ev.target.closest('.col'); if (c) showTip(c); }));
$('#view').addEventListener('pointerout', ev => { if (ev.pointerType === 'mouse') hideTips(); });
$('#view').addEventListener('focusout', hideTips);

render();

// Supabase sync (login first, then swap local storage for the database)
(async () => {
  try {
    const user = await requireLogin();
    me = { name: user.email };
    render();
    const back = () => {
      R.tx = R.acc = R.cat = R.set = null;
      bud = Number(ls.get('bud')) > 0 ? Number(ls.get('bud')) : 0;
      catBuds = loadObj('catBuds');
      D.tx = loadLocal('tx').filter(okTx);
      D.acc = loadLocal('acc');
      D.cat = loadLocal('cat');
      render();
    };
    const rows = s => s.docs.map(d => ({ id: d.id, ...d.data() }));
    R.tx = txColl; R.acc = accColl; R.cat = catColl; R.set = setColl;
    R.tx.onSnapshot(s => { D.tx = rows(s).filter(okTx); render(); }, back);
    R.acc.onSnapshot(s => { D.acc = rows(s).filter(a => a.name && a.kind); render(); }, back);
    R.cat.onSnapshot(s => { D.cat = rows(s).filter(c => c.name && c.type); render(); if (ed) paintSheet(); }, back);
    R.set.onSnapshot(s => {
      const allSets = rows(s);
      const d = allSets.find(x => x.id === 'budget');
      bud = d && +d.amount > 0 ? +d.amount : 0;
      const cb = allSets.find(x => x.id === 'catBuds');
      if (cb) { const { id, ...rest } = cb; catBuds = rest; } else catBuds = {};
      render();
    }, back);
  } catch {}
})();
