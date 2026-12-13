'use strict';

/* ============ Helpers ============ */
const $ = s => document.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const pad = n => String(n).padStart(2, '0');
const krw = n => (n < 0 ? '−' : '') + '₩' + Math.abs(Math.round(n)).toLocaleString('en-US');
const compact = n => '₩' + new Intl.NumberFormat('en-US', { notation: 'compact', maximumFractionDigits: 1 }).format(n);
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const MONTHS_LONG = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const ym = (y, m) => `${y}-${pad(m + 1)}`;            // m is 0-based
const daysIn = (y, m) => new Date(y, m + 1, 0).getDate();
const shortDate = iso => { const [, m, d] = iso.split('-'); return `${MONTHS[+m - 1]} ${+d}`; };

/* Demo "today": the sample data runs to Jun 18, 2026, like the Figma frames. */
const TODAY = '2026-06-18';
const [TY, TM, TD] = TODAY.split('-').map(Number);

/* ============ Categories & budgets (KRW) ============ */
const CATS = {
  expense: [
    { id: 'housing', name: 'Housing', budget: 1000000 },
    { id: 'food', name: 'Food & drink', budget: 400000 },
    { id: 'transport', name: 'Transport', budget: 200000 },
    { id: 'shopping', name: 'Shopping', budget: 200000 },
    { id: 'other', name: 'Other', budget: 150000 },
  ],
  income: [
    { id: 'salary', name: 'Salary' },
    { id: 'side', name: 'Side income' },
    { id: 'gift', name: 'Other income' },
  ],
};
const ALL_CATS = [...CATS.expense, ...CATS.income];
const catOf = id => ALL_CATS.find(c => c.id === id) || CATS.expense[4];
const color = id => `var(--c-${id})`;
const BUDGET_TOTAL = CATS.expense.reduce((a, c) => a + c.budget, 0);
const ALERT = 0.8;

/* Bills that repeat every month on a fixed day. */
const RECURRING = [
  { merchant: 'Netflix', amount: 17000, day: 21, cat: 'other' },
  { merchant: 'Gym membership', amount: 79000, day: 25, cat: 'other' },
  { merchant: 'Home internet', amount: 33000, day: 28, cat: 'housing' },
];

/* ============ Sample data ============ */
// [day, type, category, merchant, amount, tags, note] — June 2026, matching the Figma story.
const JUNE = [
  [1, 'expense', 'housing', 'Monthly rent', 850000, ['rent', 'recurring']],
  [1, 'expense', 'transport', 'Metro Pass', 55000, ['commute', 'recurring'], 'T-money monthly top-up'],
  [2, 'expense', 'food', 'Station Café', 4800, ['coffee']],
  [2, 'expense', 'food', 'Corner Market', 32600, ['groceries']],
  [3, 'expense', 'food', 'Noon Kitchen', 11000, ['lunch']],
  [3, 'expense', 'shopping', 'Olive Young', 27900, ['personal']],
  [4, 'expense', 'food', 'Little Finch Café', 5500, ['coffee']],
  [4, 'expense', 'other', 'Pharmacy', 12800, ['health', 'reimbursable']],
  [5, 'expense', 'housing', 'Building maintenance', 118000, ['utilities', 'recurring']],
  [5, 'expense', 'food', 'Noon Kitchen', 9500, ['lunch']],
  [6, 'expense', 'food', 'Chicken & beer', 38000, ['friends']],
  [7, 'expense', 'shopping', 'Daiso', 14500, ['home']],
  [8, 'expense', 'food', 'Corner Market', 41200, ['groceries']],
  [9, 'expense', 'transport', 'Kakao T', 13400, ['taxi', 'reimbursable'], 'Client visit'],
  [9, 'expense', 'food', 'Station Café', 4800, ['coffee']],
  [10, 'income', 'salary', 'Monthly salary', 3850000, ['salary']],
  [10, 'expense', 'other', 'Phone bill', 59000, ['recurring']],
  [11, 'expense', 'food', 'Noon Kitchen', 10500, ['lunch']],
  [12, 'expense', 'shopping', 'Musinsa', 129000, ['clothes']],
  [12, 'expense', 'food', 'Little Finch Café', 6000, ['coffee']],
  [13, 'expense', 'food', 'Korean BBQ dinner', 64000, ['friends']],
  [13, 'expense', 'other', 'CGV movie', 28000, ['fun']],
  [14, 'expense', 'food', 'Corner Market', 36800, ['groceries']],
  [15, 'income', 'side', 'Freelance design', 420000, ['freelance']],
  [15, 'expense', 'food', 'Noon Kitchen', 9000, ['lunch']],
  [16, 'expense', 'shopping', 'Field Supply', 24000, ['home']],
  [16, 'expense', 'food', 'Station Café', 4800, ['coffee']],
  [17, 'expense', 'transport', 'Korail KTX', 59800, ['travel']],
  [17, 'expense', 'food', 'Noon Kitchen', 11000, ['lunch']],
  [18, 'expense', 'food', 'Corner Market', 28700, ['groceries'], 'Weekly groceries'],
  [18, 'expense', 'food', 'Little Finch Café', 5200, ['coffee']],
];

// Small seeded PRNG so Jan–May look the same on every load.
const rng = seed => () => {
  seed = (seed + 0x6D2B79F5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};

function sampleData() {
  const out = [];
  const add = (m, d, type, cat, merchant, amount, tags = [], note = '') =>
    out.push({ id: 's' + (out.length + 1), date: `2026-${pad(m)}-${pad(d)}`, type, cat, merchant, amount, tags, note });

  for (let m = 1; m <= 5; m++) {
    const r = rng(m * 97);
    const pick = a => a[Math.floor(r() * a.length)];
    add(m, 1, 'expense', 'housing', 'Monthly rent', 850000, ['rent', 'recurring']);
    add(m, 1, 'expense', 'transport', 'Metro Pass', 55000, ['commute', 'recurring']);
    add(m, 5, 'expense', 'housing', 'Building maintenance', 100000 + Math.round(r() * 30) * 1000, ['utilities', 'recurring']);
    add(m, 10, 'income', 'salary', 'Monthly salary', 3850000, ['salary']);
    add(m, 10, 'expense', 'other', 'Phone bill', 59000, ['recurring']);
    RECURRING.forEach(x => add(m, x.day, 'expense', x.cat, x.merchant, x.amount, ['recurring']));
    if (r() < 0.6) add(m, 15, 'income', 'side', 'Freelance design', (2 + Math.floor(r() * 5)) * 100000, ['freelance']);

    for (let d = 1; d <= daysIn(2026, m - 1); d++) {
      const wd = new Date(2026, m - 1, d).getDay();
      if (r() < 0.5) add(m, d, 'expense', 'food', pick(['Station Café', 'Little Finch Café']), pick([4800, 5200, 5500, 6000]), ['coffee']);
      if (wd > 0 && wd < 6 && r() < 0.65) add(m, d, 'expense', 'food', 'Noon Kitchen', (9 + Math.floor(r() * 3)) * 1000, ['lunch']);
      if (wd === 0) add(m, d, 'expense', 'food', 'Corner Market', (26 + Math.floor(r() * 18)) * 1000 + pick([0, 400, 800]), ['groceries']);
      if (r() < 0.1) add(m, d, 'expense', 'shopping', pick(['Olive Young', 'Daiso', 'Musinsa', 'Coupang']), (1 + Math.floor(r() * 8)) * 10000 + pick([0, 4500, 9900]), ['personal']);
      if (r() < 0.09) add(m, d, 'expense', 'food', pick(['Chicken & beer', 'Korean BBQ dinner', 'Tteokbokki night']), (3 + Math.floor(r() * 4)) * 10000, ['friends']);
      if (r() < 0.07) add(m, d, 'expense', 'transport', 'Kakao T', (8 + Math.floor(r() * 10)) * 1000, ['taxi']);
    }
  }
  JUNE.forEach(([d, ...rest]) => add(6, d, ...rest));
  return out;
}

/* ============ State ============ */
const KEY = 'pulselog.v2.entries';
let entries;
try { entries = JSON.parse(localStorage.getItem(KEY)); } catch (e) { entries = null; }
if (!Array.isArray(entries)) entries = sampleData();
const persist = () => { try { localStorage.setItem(KEY, JSON.stringify(entries)); } catch (e) { /* private mode: keep in memory */ } };

const view = { y: TY, m: TM - 1, page: 'dash', day: null };
const FIRST = { y: 2026, m: 0 };          // earliest month with sample data

const inMonth = (y, m) => entries.filter(t => t.date.startsWith(ym(y, m)));
const total = (list, type) => list.reduce((a, t) => a + (t.type === type ? t.amount : 0), 0);
// How many days of the month count as "so far": up to today in the current month, all days in a past month.
const elapsed = (y, m) => {
  const key = ym(y, m), now = ym(TY, TM - 1);
  return key < now ? daysIn(y, m) : key === now ? TD : 0;
};

/* ============ Theme ============ */
const themeBtn = $('#themeBtn');
function applyTheme(t) {
  document.documentElement.dataset.theme = t;
  themeBtn.querySelector('use').setAttribute('href', t === 'dark' ? '#i-sun' : '#i-moon');
  themeBtn.setAttribute('aria-label', t === 'dark' ? 'Switch to light mode' : 'Switch to dark mode');
  document.querySelector('meta[name="theme-color"]').content = t === 'dark' ? '#0e141b' : '#f3f5f8';
}
themeBtn.addEventListener('click', () => {
  const next = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark';
  try { localStorage.setItem('pulselog.theme', next); } catch (e) { /* ignore */ }
  applyTheme(next);
});
applyTheme(document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light');

/* ============ Charts ============ */
const niceMax = v => {
  if (v <= 0) return 1000;
  const p = 10 ** Math.floor(Math.log10(v));
  return [1, 1.4, 2, 3, 4, 5, 6, 8, 10].map(s => s * p).find(s => s >= v);
};

function plotFrame(max, cols, labels) {
  const ticks = [max, max / 2, 0];
  return `
    <div class="y-axis">${ticks.map((v, i) => `<span class="axis-label" style="top:${i * 50}%">${v ? compact(v) : '₩0'}</span>`).join('')}</div>
    <div class="plot-area">
      ${ticks.map((_, i) => `<i class="grid-line" style="top:${i * 50}%"></i>`).join('')}
      <div class="bars">${cols}</div>
    </div>
    <div class="x-axis">${labels}</div>`;
}

function renderPulse(daily, n) {
  const svg = $('#pulse');
  if (!n) { svg.innerHTML = ''; return; }
  let run = 0;
  const cum = daily.slice(0, n).map(v => (run += v));
  const max = cum[cum.length - 1] || 1;
  const pts = cum.map((v, i) => [2 + (n === 1 ? 146 : (i / (n - 1)) * 144), 70 - (v / max) * 60]);
  const line = pts.map(p => p.map(c => c.toFixed(1)).join(',')).join(' ');
  const [lx, ly] = pts[pts.length - 1];
  svg.innerHTML = `
    ${[16, 36, 56].map(y => `<line x1="2" x2="148" y1="${y}" y2="${y}" stroke="var(--accent)" stroke-opacity=".25" stroke-dasharray="3 4"/>`).join('')}
    <polygon points="2,72 ${line} ${lx.toFixed(1)},72" fill="var(--accent)" fill-opacity=".12"/>
    <polyline points="${line}" fill="none" stroke="var(--accent)" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"/>
    <circle cx="${lx}" cy="${ly}" r="3.5" fill="var(--accent)"/>`;
}

function renderDonut(cats, sum) {
  const r = 58, c = 2 * Math.PI * r, gap = cats.length > 1 ? 3 : 0;
  let off = 0;
  $('#donut').innerHTML = `<circle cx="69" cy="69" r="${r}" fill="none" stroke="var(--bg)" stroke-width="14"/>` +
    cats.map(k => {
      const len = (k.amount / sum) * c;
      const seg = `<circle cx="69" cy="69" r="${r}" fill="none" stroke="${color(k.id)}" stroke-width="14"
        stroke-dasharray="${Math.max(len - gap, 0.5)} ${c}" stroke-dashoffset="${-off}"/>`;
      off += len;
      return seg;
    }).join('');
}

function renderDayPlot(list, y, m, n) {
  const el = $('#dayPlot');
  const mon = MONTHS[m];
  $('#dayRange').textContent = n ? `${mon.toUpperCase()} 1–${n}` : mon.toUpperCase();
  if (!n) { el.innerHTML = '<p class="muted-12 empty" style="grid-column:1/-1">Nothing logged for this month yet.</p>'; return; }

  const daily = Array(n).fill(0);
  list.forEach(t => { if (t.type === 'expense') daily[+t.date.slice(8) - 1] += t.amount; });
  const max = niceMax(Math.max(...daily));
  if (view.day == null || view.day > n) {
    // Default to the most recent day that has spending.
    view.day = daily.map((v, i) => (v ? i + 1 : 0)).filter(Boolean).pop() || n;
  }

  const cols = daily.map((v, i) => {
    const d = i + 1, on = d === view.day;
    return `<button type="button" class="col col-btn${on ? ' on' : ''}" data-day="${d}" aria-pressed="${on}"
      aria-label="${mon} ${d}: ${krw(v)}"><span class="bar" style="--h:${(v / max) * 100}%"></span></button>`;
  }).join('');
  const labels = daily.map((_, i) => {
    const d = i + 1;
    const show = (d - 1) % 4 === 0 || d === n;
    return `<span class="axis-label">${show ? (d === 1 ? `${mon} 1` : d) : ''}</span>`;
  }).join('');

  el.innerHTML = plotFrame(max, cols, labels);
  el.style.gridTemplateRows = '104px 18px';

  // Tooltip over the selected day; shift it inward near the edges so it never clips.
  const v = daily[view.day - 1];
  const x = ((view.day - 0.5) / n) * 100;
  const shift = x < 15 ? '-12%' : x > 85 ? '-88%' : '-50%';
  el.querySelector('.plot-area').insertAdjacentHTML('beforeend',
    `<span class="guide" style="--x:${x}%;--h:${(v / max) * 100}%"></span>
     <div class="tip" style="--x:${x}%;--h:${(v / max) * 100}%;--shift:${shift}"><span>${mon.toUpperCase()} ${view.day}</span><b>${krw(v)}</b></div>`);
}

function renderMonthPlot(y, m) {
  const months = [];
  for (let i = 5; i >= 0; i--) {
    const d = new Date(y, m - i, 1);
    const list = inMonth(d.getFullYear(), d.getMonth());
    months.push({ label: MONTHS[d.getMonth()], spent: total(list, 'expense'), inc: total(list, 'income') });
  }
  const max = niceMax(Math.max(...months.flatMap(x => [x.spent, x.inc])));
  const cols = months.map((x, i) => `
    <div class="col month-col${i === 5 ? ' on' : ''}" role="img" aria-label="${x.label}: spent ${krw(x.spent)}, income ${krw(x.inc)}">
      <span class="bar" style="--h:${(x.spent / max) * 100}%"></span>
      <span class="bar inc" style="--h:${(x.inc / max) * 100}%"></span>
    </div>`).join('');
  const labels = months.map((x, i) => `<span class="axis-label${i === 5 ? ' on' : ''}">${x.label}</span>`).join('');
  const el = $('#monthPlot');
  el.innerHTML = plotFrame(max, cols, labels);
  el.style.gridTemplateRows = '104px 18px';
}

/* ============ Dashboard ============ */
function renderDash() {
  const { y, m } = view;
  const list = inMonth(y, m);
  const n = elapsed(y, m);
  const inc = total(list, 'income'), exp = total(list, 'expense');
  const expenses = list.filter(t => t.type === 'expense');

  $('#sumInc').textContent = krw(inc);
  $('#sumExp').textContent = krw(exp);
  $('#sumBal').textContent = krw(inc - exp);
  $('#heroAmount').textContent = krw(exp);

  // Compare with the same days of last month, so a half-month isn't compared with a full one.
  const p = new Date(y, m - 1, 1);
  const prevSame = inMonth(p.getFullYear(), p.getMonth()).filter(t => t.type === 'expense' && +t.date.slice(8) <= (n || daysIn(y, m)));
  const prev = total(prevSame, 'expense');
  const badge = $('#cmpBadge');
  if (prev && exp) {
    const pct = ((exp - prev) / prev) * 100;
    badge.textContent = `${pct <= 0 ? '↓' : '↑'} ${Math.abs(pct).toFixed(1)}%`;
    badge.style.color = pct <= 0 ? 'var(--inc)' : 'var(--exp)';
    badge.hidden = false;
    $('#cmpLabel').textContent = `vs. ${MONTHS[p.getMonth()]}`;
  } else {
    badge.hidden = true;
    $('#cmpLabel').textContent = 'No earlier month to compare';
  }

  const daily = Array(daysIn(y, m)).fill(0);
  expenses.forEach(t => { daily[+t.date.slice(8) - 1] += t.amount; });
  renderPulse(daily, n);
  $('#pulseRange').textContent = n ? `${MONTHS[m].toUpperCase()} 1–${n}` : '';

  // Reimbursements and upcoming bills
  const reimb = expenses.filter(t => t.tags.includes('reimbursable'));
  $('#reimbValue').textContent = reimb.length ? `${reimb.length} pending · ${krw(total(reimb, 'expense'))}` : 'None pending';
  const isNow = ym(y, m) === ym(TY, TM - 1);
  const due = isNow ? RECURRING.filter(r => r.day > TD && !list.some(t => t.merchant === r.merchant)) : [];
  $('#recurValue').textContent = due.length ? `${due.length} upcoming · ${krw(due.reduce((a, r) => a + r.amount, 0))}` : 'Nothing due';
  $('#recurSub').textContent = due.length ? `#recurring · next ${MONTHS[m]} ${due[0].day}` : '#recurring';

  // Budgets
  const used = exp / BUDGET_TOTAL;
  $('#budgetPct').textContent = `${Math.round(used * 100)}% used`;
  $('#budgetSpent').textContent = `${krw(exp)} of ${krw(BUDGET_TOTAL)}`;
  const fill = $('#budgetFill');
  fill.style.width = `${Math.min(used, 1) * 100}%`;
  fill.className = 'meter-fill' + (used >= 1 ? ' over' : used >= ALERT ? ' warn' : '');
  const left = BUDGET_TOTAL - exp, rest = daysIn(y, m) - n;
  $('#budgetNote').textContent = left < 0 ? `${krw(-left)} over budget`
    : rest > 0 && n > 0 ? `${krw(left)} left  ·  ${krw(left / rest)}/day for ${rest} days` : `${krw(left)} left`;

  const byCat = CATS.expense.map(c => ({ ...c, amount: total(expenses.filter(t => t.cat === c.id), 'expense') }));
  $('#budgetRows').innerHTML = byCat.map(c => `
    <div class="budget-row${c.amount > c.budget ? ' over' : ''}" style="--dot:${color(c.id)}">
      <span class="cat-name"><i class="dot"></i>${esc(c.name)}</span>
      <span class="track" role="progressbar" aria-label="${esc(c.name)} budget" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${Math.round((c.amount / c.budget) * 100)}">
        <span style="width:${Math.min(c.amount / c.budget, 1) * 100}%"></span></span>
      <span class="muted-11">${krw(c.amount)} / ${krw(c.budget)}</span>
    </div>`).join('');

  // Where it went
  const spentCats = byCat.filter(c => c.amount > 0).sort((a, b) => b.amount - a.amount);
  $('#catCount').textContent = `${spentCats.length} ${spentCats.length === 1 ? 'category' : 'categories'}`;
  $('#donutTotal').textContent = krw(exp);
  renderDonut(spentCats, exp || 1);
  $('#catRows').innerHTML = spentCats.length ? spentCats.map(c => `
    <div class="cat-row">
      <span class="cat-name" style="--dot:${color(c.id)}"><i class="dot"></i>${esc(c.name)}</span>
      <span class="cat-amt"><b>${krw(c.amount)}</b><span class="axis-label">${Math.round((c.amount / exp) * 100)}%</span></span>
    </div>`).join('') : '<span class="muted-12">No spending yet.</span>';

  // Highlights
  $('#avgValue').textContent = krw(n ? exp / n : 0);
  $('#avgNote').textContent = `Across ${n} day${n === 1 ? '' : 's'}`;
  const big = expenses.reduce((a, t) => (!a || t.amount > a.amount ? t : a), null);
  const bigTile = $('#bigTile');
  bigTile.disabled = !big;
  bigTile.dataset.id = big ? big.id : '';
  bigTile.setAttribute('aria-label', big ? `Biggest expense: ${big.merchant}, ${krw(big.amount)}. Edit entry` : 'No expenses yet');
  $('#bigValue').textContent = big ? krw(big.amount) : '—';
  $('#bigNote').textContent = big ? `${big.merchant} · ${shortDate(big.date)}` : 'Nothing logged';

  renderDayPlot(list, y, m, n);
  renderMonthPlot(y, m);
}

/* Placeholder for the screens that come next: a plain list so entries can be edited. */
function renderOther() {
  const titles = { tx: 'Transactions', report: 'Report', profile: 'Profile' };
  $('#otherTitle').textContent = titles[view.page];
  const list = inMonth(view.y, view.m).sort((a, b) => b.date.localeCompare(a.date) || b.id.localeCompare(a.id));
  $('#recentList').innerHTML = list.length ? list.map(t => `
    <button type="button" class="entry-row" data-id="${esc(t.id)}">
      <span class="entry-main"><b>${esc(t.merchant)}</b>
        <span class="entry-meta" style="--dot:${color(t.cat)}"><i class="dot"></i>${esc(catOf(t.cat).name)} · ${shortDate(t.date)}</span></span>
      <span class="entry-amt ${t.type === 'income' ? 'c-inc' : 'c-exp'}">${t.type === 'income' ? '+' : '−'}${krw(t.amount)}</span>
    </button>`).join('') : '<p class="empty">No entries this month.</p>';
}

function render() {
  const { y, m } = view;
  $('#monthLabel').textContent = `${MONTHS_LONG[m]} ${y}`;
  $('#prevMonth').disabled = ym(y, m) <= ym(FIRST.y, FIRST.m);
  $('#nextMonth').disabled = ym(y, m) >= ym(TY, TM - 1);
  $('#page-dash').hidden = view.page !== 'dash';
  $('#page-other').hidden = view.page === 'dash';
  if (view.page === 'dash') renderDash(); else renderOther();
}

/* ============ Navigation ============ */
function goMonth(step) {
  const d = new Date(view.y, view.m + step, 1);
  view.y = d.getFullYear(); view.m = d.getMonth(); view.day = null;
  render();
}
$('#prevMonth').addEventListener('click', () => goMonth(-1));
$('#nextMonth').addEventListener('click', () => goMonth(1));

document.querySelectorAll('.tab').forEach(tab => tab.addEventListener('click', () => {
  view.page = tab.dataset.page;
  document.querySelectorAll('.tab').forEach(t => t.toggleAttribute('aria-current', t === tab));
  tab.setAttribute('aria-current', 'page');
  render();
  window.scrollTo(0, 0);
}));

$('#dayPlot').addEventListener('click', e => {
  const col = e.target.closest('[data-day]');
  if (!col) return;
  view.day = +col.dataset.day;
  renderDayPlot(inMonth(view.y, view.m), view.y, view.m, elapsed(view.y, view.m));
  $(`#dayPlot [data-day="${view.day}"]`).focus();
});

const byId = id => entries.find(t => t.id === id);
$('#bigTile').addEventListener('click', e => { const t = byId(e.currentTarget.dataset.id); if (t) openSheet(t); });
$('#recentList').addEventListener('click', e => { const row = e.target.closest('[data-id]'); if (row) openSheet(byId(row.dataset.id)); });
$('#addBtn').addEventListener('click', () => openSheet());

/* ============ Entry sheet ============ */
const sheet = $('#sheet'), form = $('#entryForm');
const f = {
  amount: $('#fAmount'), merchant: $('#fMerchant'), date: $('#fDate'), cat: $('#fCat'),
  catDot: $('#fCatDot'), tag: $('#fTag'), tagList: $('#tagList'), note: $('#fNote'),
};
let editing = null, tags = [], opener = null;

const typeVal = () => form.elements.type.value;
const parseAmount = s => +String(s).replace(/[^\d]/g, '') || 0;

function fillCats(type, selected) {
  f.cat.innerHTML = '<option value="" disabled>Choose category</option>' +
    CATS[type].map(c => `<option value="${c.id}">${esc(c.name)}</option>`).join('');
  f.cat.value = CATS[type].some(c => c.id === selected) ? selected : '';
  syncCat();
}
function syncCat() {
  const v = f.cat.value;
  f.cat.classList.toggle('placeholder', !v);
  f.catDot.hidden = !v;
  if (v) f.catDot.style.setProperty('--dot', color(v));
}
function paintTags() {
  f.tagList.innerHTML = tags.map((t, i) => `<span class="tag">#${esc(t)}<button type="button" data-i="${i}" aria-label="Remove #${esc(t)}"><svg class="ic"><use href="#i-close"/></svg></button></span>`).join('');
  f.tag.placeholder = tags.length ? 'Add tag' : 'Add a hashtag';
}
function addTag(raw) {
  const t = raw.trim().replace(/^#+/, '').replace(/\s+/g, '-').toLowerCase().slice(0, 24);
  if (t && !tags.includes(t)) tags.push(t);
  f.tag.value = '';
  paintTags();
}
function clearErrors() {
  form.querySelectorAll('.field.invalid').forEach(x => x.classList.remove('invalid'));
  form.querySelectorAll('.err').forEach(x => (x.textContent = ''));
  form.querySelectorAll('[aria-invalid]').forEach(x => x.removeAttribute('aria-invalid'));
}

// Smart pick: the latest bill tagged #recurring, ready to log again with one tap.
const repeatPick = () => entries
  .filter(t => t.type === 'expense' && t.tags.includes('recurring') && t.date <= TODAY)
  .sort((a, b) => b.date.localeCompare(a.date))[0];

function fill(t) {
  form.elements.type.value = t.type;
  f.amount.value = t.amount ? t.amount.toLocaleString('en-US') : '';
  f.merchant.value = t.merchant || '';
  f.date.value = t.date || TODAY;
  fillCats(t.type, t.cat);
  tags = [...(t.tags || [])];
  paintTags();
  f.note.value = t.note || '';
}

function openSheet(t) {
  editing = t || null;
  opener = document.activeElement;
  clearErrors();
  resetDelete();
  fill(t || { type: 'expense', date: ym(view.y, view.m) === ym(TY, TM - 1) ? TODAY : `${ym(view.y, view.m)}-01` });

  $('#sheetTitle').textContent = t ? 'Edit entry' : 'Add entry';
  $('#sheetSub').textContent = t ? 'Update the details for this transaction.' : 'Log an expense or income in seconds.';
  $('#saveBtn').innerHTML = t ? 'Save changes' : '<svg class="ic ic-17"><use href="#i-plus"/></svg>Save entry';
  $('#deleteBtn').hidden = !t;

  const pick = !t && repeatPick();
  $('#repeat').hidden = !pick;
  if (pick) {
    $('#repeatName').textContent = pick.merchant;
    $('#repeatAmount').textContent = krw(pick.amount);
    $('#repeatSub').textContent = [catOf(pick.cat).name, ...pick.tags.map(x => '#' + x)].join(' · ');
    $('#repeatUse').onclick = () => { fill({ ...pick, date: f.date.value }); f.amount.focus(); };
  }

  sheet.classList.remove('closing');
  sheet.style.transform = '';
  sheet.showModal();
  (t ? f.merchant : f.amount).focus();
}

function closeSheet() {
  if (!sheet.open || sheet.classList.contains('closing')) return;
  sheet.classList.add('closing');
  const done = () => { sheet.classList.remove('closing'); sheet.close(); };
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) done();
  else sheet.addEventListener('animationend', done, { once: true });
}
sheet.addEventListener('close', () => { editing = null; if (opener && opener.isConnected) opener.focus(); });
sheet.addEventListener('cancel', e => { e.preventDefault(); closeSheet(); });     // Esc
sheet.addEventListener('click', e => { if (e.target === sheet) closeSheet(); });  // scrim
$('#closeSheet').addEventListener('click', closeSheet);

form.addEventListener('change', e => {
  if (e.target.name === 'type') fillCats(typeVal(), f.cat.value);
  if (e.target === f.cat) syncCat();
});
f.amount.addEventListener('input', () => {
  const n = parseAmount(f.amount.value);
  f.amount.value = n ? Math.min(n, 999999999999).toLocaleString('en-US') : '';
});
f.tag.addEventListener('keydown', e => {
  if (['Enter', ',', ' '].includes(e.key)) { e.preventDefault(); addTag(f.tag.value); }
  else if (e.key === 'Backspace' && !f.tag.value && tags.length) { tags.pop(); paintTags(); }
});
f.tag.addEventListener('blur', () => { if (f.tag.value.trim()) addTag(f.tag.value); });
$('#tagBox').addEventListener('click', e => {
  const x = e.target.closest('button[data-i]');
  if (x) { tags.splice(+x.dataset.i, 1); paintTags(); }
  f.tag.focus();
});

function invalid(input, errId, msg) {
  input.closest('.field').classList.add('invalid');
  input.setAttribute('aria-invalid', 'true');
  $(errId).textContent = msg;
  return input;
}

form.addEventListener('submit', e => {
  e.preventDefault();
  clearErrors();
  if (f.tag.value.trim()) addTag(f.tag.value);
  const amount = parseAmount(f.amount.value);
  const merchant = f.merchant.value.trim();
  const bad = [
    !amount && invalid(f.amount, '#eAmount', 'Enter an amount above ₩0.'),
    !merchant && invalid(f.merchant, '#eMerchant', 'Add a merchant or source.'),
    !f.cat.value && invalid(f.cat, '#eCat', 'Pick a category.'),
  ].find(Boolean);
  if (bad) { bad.focus(); return; }

  const data = { type: typeVal(), amount, merchant, date: f.date.value || TODAY, cat: f.cat.value, tags: [...tags], note: f.note.value.trim() };
  if (editing) Object.assign(editing, data);
  else entries.push({ id: 'u' + Date.now().toString(36), ...data });
  persist();

  // Jump to the month the entry landed in (clamped to the months the app shows).
  const [ey, em] = data.date.split('-').map(Number);
  if (ym(ey, em - 1) >= ym(FIRST.y, FIRST.m) && ym(ey, em - 1) <= ym(TY, TM - 1)) { view.y = ey; view.m = em - 1; }
  render();
  closeSheet();
});

// Delete asks for a second tap instead of a browser dialog.
const delBtn = $('#deleteBtn');
let delTimer = 0;
function resetDelete() {
  clearTimeout(delTimer);
  delBtn.classList.remove('confirm');
  delBtn.querySelector('span').textContent = 'Delete';
}
delBtn.addEventListener('click', () => {
  if (!editing) return;
  if (!delBtn.classList.contains('confirm')) {
    delBtn.classList.add('confirm');
    delBtn.querySelector('span').textContent = 'Tap to confirm';
    delTimer = setTimeout(resetDelete, 3000);
    return;
  }
  entries = entries.filter(t => t !== editing);
  persist();
  render();
  closeSheet();
});

// Drag the handle down to dismiss.
const handle = $('#handle');
let dragY = null;
handle.addEventListener('pointerdown', e => { dragY = e.clientY; handle.setPointerCapture(e.pointerId); sheet.style.transition = 'none'; });
handle.addEventListener('pointermove', e => {
  if (dragY == null) return;
  sheet.style.transform = `translateY(${Math.max(0, e.clientY - dragY)}px)`;
});
handle.addEventListener('pointerup', e => {
  if (dragY == null) return;
  const moved = e.clientY - dragY;
  dragY = null;
  sheet.style.transition = 'transform .2s ease';
  if (moved > 90) sheet.close();   // already off-screen: skip the slide-out animation
  sheet.style.transform = '';
});

render();
