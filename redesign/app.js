'use strict';

/* ============ Helpers ============ */
const $ = s => document.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const pad = n => String(n).padStart(2, '0');

/* ============ Currencies ============ */
// Amounts are stored in the currency they were paid in; totals convert to the main currency.
const CURS = ['KRW', 'USD', 'EUR', 'JPY'];
const DEC = c => (c === 'KRW' || c === 'JPY' ? 0 : 2);
const RATE_KEY = 'pulselog.v2.rates', MAIN_KEY = 'pulselog.v2.main';
// Units per 1 EUR. shortcut: approximate offline fallback, replaced by live ECB rates when online.
const FALLBACK = { EUR: 1, USD: 1.16, KRW: 1700, JPY: 180 };
const okRates = r => r && CURS.every(c => Number.isFinite(r[c]) && r[c] > 0);
let rateInfo = (() => { try { return JSON.parse(localStorage.getItem(RATE_KEY)); } catch (e) { return null; } })();
if (!rateInfo || !okRates(rateInfo.rates)) rateInfo = { rates: FALLBACK, date: '' };
let MAIN = (() => { try { return localStorage.getItem(MAIN_KEY); } catch (e) { return null; } })();
if (!CURS.includes(MAIN)) MAIN = 'KRW';
const conv = (n, from, to = MAIN) => (from === to ? n : (n / rateInfo.rates[from]) * rateInfo.rates[to]);
const toMain = t => conv(t.amount, t.cur);
const fmtCache = {};
const nf = (cur, compact) => fmtCache[cur + compact] ||= new Intl.NumberFormat('en-US', { style: 'currency', currency: cur, currencyDisplay: 'narrowSymbol',
  ...(compact ? { notation: 'compact', maximumFractionDigits: 1 } : {}) });
const money = (n, cur = MAIN) => (n < 0 && Math.abs(n) >= 10 ** -DEC(cur) / 2 ? '−' : '') + nf(cur).format(Math.abs(n));
const compact = n => nf(MAIN, true).format(n);
const sym = c => nf(c).format(0).replace(/[\d.,\s]/g, '');
const roundCur = (n, cur) => Math.round(n * 10 ** DEC(cur)) / 10 ** DEC(cur);
const plain = (n, cur) => n.toLocaleString('en-US', { minimumFractionDigits: DEC(cur), maximumFractionDigits: DEC(cur) });
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const MONTHS_LONG = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const ym = (y, m) => `${y}-${pad(m + 1)}`;            // m is 0-based
const daysIn = (y, m) => new Date(y, m + 1, 0).getDate();
const shortDate = iso => { const [, m, d] = iso.split('-'); return `${MONTHS[+m - 1]} ${+d}`; };

/* Today in the device's time zone. Sample data is built around it: five full months plus this month so far. */
const NOW = new Date();
const TODAY = `${NOW.getFullYear()}-${pad(NOW.getMonth() + 1)}-${pad(NOW.getDate())}`;
const [TY, TM, TD] = TODAY.split('-').map(Number);

/* ============ Categories (budget = suggested monthly limit in KRW) ============ */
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

const ALERT = 0.8;

/* Bills that repeat every month on a fixed day. */
const RECURRING = [
  { merchant: 'Netflix', amount: 17000, day: 21, cat: 'other' },
  { merchant: 'Gym membership', amount: 79000, day: 25, cat: 'other' },
  { merchant: 'Home internet', amount: 33000, day: 28, cat: 'housing' },
];

/* ============ Sample data ============ */
// [day, type, category, merchant, amount, tags, note] — the current month (up to today), from the Figma June story.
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
// Paid abroad, kept in the currency they were paid in: [day, type, category, merchant, amount, tags, note, currency, account]
const ABROAD = [
  [6, 'expense', 'food', 'Ichiran Ramen', 1290, ['travel'], 'Tokyo weekend', 'JPY', 'a7'],
  [6, 'expense', 'transport', 'Suica top-up', 3000, ['travel'], '', 'JPY', 'a7'],
  [7, 'expense', 'shopping', 'Don Quijote', 4380, ['travel'], '', 'JPY', 'a7'],
  [7, 'expense', 'food', 'Blue Bottle Coffee', 680, ['coffee', 'travel'], '', 'JPY', 'a7'],
  [12, 'expense', 'shopping', 'Amazon', 34.99, ['online'], 'Phone case', 'USD', 'a6'],
];

// Small seeded PRNG so the earlier months look the same on every load.
const rng = seed => () => {
  seed = (seed + 0x6D2B79F5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};

function sampleData() {
  const out = [];
  const add = (y, m, d, type, cat, merchant, amount, tags = [], note = '', cur = 'KRW', acc = '') =>
    out.push({ id: 's' + (out.length + 1), date: `${y}-${pad(m)}-${pad(d)}`, type, cat, merchant, amount, cur, acc, tags, note });

  for (let k = 5; k >= 1; k--) {
    const first = new Date(TY, TM - 1 - k, 1), y = first.getFullYear(), mm = first.getMonth() + 1;
    const m = (...a) => add(y, mm, ...a);
    const r = rng(mm * 97);
    const pick = a => a[Math.floor(r() * a.length)];
    m(1, 'expense', 'housing', 'Monthly rent', 850000, ['rent', 'recurring']);
    m(1, 'expense', 'transport', 'Metro Pass', 55000, ['commute', 'recurring']);
    m(5, 'expense', 'housing', 'Building maintenance', 100000 + Math.round(r() * 30) * 1000, ['utilities', 'recurring']);
    m(10, 'income', 'salary', 'Monthly salary', 3850000, ['salary']);
    m(10, 'expense', 'other', 'Phone bill', 59000, ['recurring']);
    RECURRING.forEach(x => m(x.day, 'expense', x.cat, x.merchant, x.amount, ['recurring']));
    if (r() < 0.6) m(15, 'income', 'side', 'Freelance design', (2 + Math.floor(r() * 5)) * 100000, ['freelance']);

    for (let d = 1; d <= daysIn(y, mm - 1); d++) {
      const wd = new Date(y, mm - 1, d).getDay();
      if (r() < 0.5) m(d, 'expense', 'food', pick(['Station Café', 'Little Finch Café']), pick([4800, 5200, 5500, 6000]), ['coffee']);
      if (wd > 0 && wd < 6 && r() < 0.65) m(d, 'expense', 'food', 'Noon Kitchen', (9 + Math.floor(r() * 3)) * 1000, ['lunch']);
      if (wd === 0) m(d, 'expense', 'food', 'Corner Market', (26 + Math.floor(r() * 18)) * 1000 + pick([0, 400, 800]), ['groceries']);
      if (r() < 0.1) m(d, 'expense', 'shopping', pick(['Olive Young', 'Daiso', 'Musinsa', 'Coupang']), (1 + Math.floor(r() * 8)) * 10000 + pick([0, 4500, 9900]), ['personal']);
      if (r() < 0.09) m(d, 'expense', 'food', pick(['Chicken & beer', 'Korean BBQ dinner', 'Tteokbokki night']), (3 + Math.floor(r() * 4)) * 10000, ['friends']);
      if (r() < 0.07) m(d, 'expense', 'transport', 'Kakao T', (8 + Math.floor(r() * 10)) * 1000, ['taxi']);
    }
  }
  // Only this month is linked to accounts: earlier months are already in the opening balances.
  ABROAD.filter(([d]) => d <= TD).forEach(([d, ...rest]) => add(TY, TM, d, ...rest));
  JUNE.filter(([d]) => d <= TD).forEach(([d, type, cat, merchant, amount, tags, note]) =>
    add(TY, TM, d, type, cat, merchant, amount, tags, note, 'KRW', cat === 'shopping' ? 'a4' : 'a1'));
  return out;
}

/* ============ State ============ */
const KEY = 'pulselog.v2.entries';
let entries;
try { entries = JSON.parse(localStorage.getItem(KEY)); } catch (e) { entries = null; }
if (!Array.isArray(entries)) entries = sampleData();
const persist = () => { try { localStorage.setItem(KEY, JSON.stringify(entries)); } catch (e) { /* private mode: keep in memory */ } };

const ACC_KEY = 'pulselog.v2.accounts', BIRTH_KEY = 'pulselog.v2.birth';
const KINDS = {
  cash: { label: 'Cash account', icon: 'wallet', side: 'asset' },
  savings: { label: 'Savings account', icon: 'bank', side: 'asset' },
  invest: { label: 'Brokerage', icon: 'chart', side: 'asset' },
  card: { label: 'Credit card', icon: 'card', side: 'liability' },
  loan: { label: 'Loan', icon: 'loan', side: 'liability' },
};
// The balance is the opening balance plus every entry linked to the account.
const sampleAccounts = () => [
  { id: 'a1', name: 'Checking', side: 'asset', kind: 'cash', cur: 'KRW', opening: 691400 },
  { id: 'a2', name: 'Savings', side: 'asset', kind: 'savings', cur: 'KRW', opening: 12500000 },
  { id: 'a3', name: 'Investment account', side: 'asset', kind: 'invest', cur: 'KRW', opening: 8600000 },
  { id: 'a4', name: 'Credit card', side: 'liability', kind: 'card', cur: 'KRW', opening: 1059100 },
  { id: 'a5', name: 'Student loan', side: 'liability', kind: 'loan', cur: 'KRW', opening: 5600000 },
  { id: 'a6', name: 'Travel card', side: 'asset', kind: 'cash', cur: 'USD', opening: 420 },
  { id: 'a7', name: 'Yen cash', side: 'asset', kind: 'cash', cur: 'JPY', opening: 30000 },
];
let accounts;
try { accounts = JSON.parse(localStorage.getItem(ACC_KEY)); } catch (e) { accounts = null; }
if (!Array.isArray(accounts)) accounts = sampleAccounts();
// Data saved before multi-currency: everything was KRW and accounts held a fixed balance.
// Also drops malformed records, so hand-edited storage can't break rendering.
function migrate() {
  entries = entries.filter(t => t && typeof t.id === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(t.date) && (t.type === 'expense' || t.type === 'income') &&
    ALL_CATS.some(c => c.id === t.cat) && Number.isFinite(t.amount) && t.amount > 0 && typeof t.merchant === 'string');
  accounts = accounts.filter(a => a && typeof a.id === 'string' && typeof a.name === 'string' && Object.hasOwn(KINDS, a.kind) && KINDS[a.kind].side === a.side);
  entries.forEach(t => { t.tags = Array.isArray(t.tags) ? t.tags.map(String) : []; t.note = String(t.note ?? ''); });
  entries.forEach(t => { if (!CURS.includes(t.cur)) t.cur = 'KRW'; if (typeof t.acc !== 'string') t.acc = ''; });
  accounts.forEach(a => {
    if (!CURS.includes(a.cur)) a.cur = 'KRW';
    if (!Number.isFinite(a.opening)) a.opening = Number.isFinite(a.balance) ? a.balance : 0;
    delete a.balance;
  });
}
migrate();
const accBal = a => entries.reduce((s, t) => t.acc !== a.id ? s
  : s + conv(t.amount, t.cur, a.cur) * ((t.type === 'income') === (a.side === 'asset') ? 1 : -1), a.opening);
const persistAcc = () => { try { localStorage.setItem(ACC_KEY, JSON.stringify(accounts)); } catch (e) { /* ignore */ } };
let birth = (() => { try { return localStorage.getItem(BIRTH_KEY); } catch (e) { return null; } })() || '';
// Strict YYYY-MM-DD check: real calendar date, not in the future.
function checkDate(s, what = 'date') {
  const [y, m, d] = /^\d{4}-\d{2}-\d{2}$/.test(s) ? s.split('-').map(Number) : [];
  const dt = y && new Date(y, m - 1, d);
  if (!dt || y < 1900 || dt.getFullYear() !== y || dt.getMonth() !== m - 1 || dt.getDate() !== d) return `Enter a valid ${what}.`;
  return s > TODAY ? 'This date is in the future.' : '';
}

/* Budgets: an overall monthly cap and optional per-category limits, saved in the currency they were set in. */
const BUD_KEY = 'pulselog.v2.budgets';
const suggestedBudgets = () => ({ cur: 'KRW', cap: CATS.expense.reduce((a, c) => a + c.budget, 0), cats: Object.fromEntries(CATS.expense.map(c => [c.id, c.budget])) });
const okLimit = v => v === null || (Number.isFinite(v) && v > 0);
const okBudgets = b => b && CURS.includes(b.cur) && okLimit(b.cap) && b.cats && typeof b.cats === 'object' && Object.values(b.cats).every(okLimit);
let budgets = (() => { try { return JSON.parse(localStorage.getItem(BUD_KEY)); } catch (e) { return null; } })();
if (!okBudgets(budgets)) budgets = suggestedBudgets();
const persistBud = () => { try { localStorage.setItem(BUD_KEY, JSON.stringify(budgets)); } catch (e) { /* ignore */ } };
const capMain = () => (budgets.cap == null ? null : conv(budgets.cap, budgets.cur));
const limitMain = id => (budgets.cats[id] == null ? null : conv(budgets.cats[id], budgets.cur));

const view = { y: TY, m: TM - 1, page: 'dash', day: null };
// Earliest month the switcher can reach: the oldest entry, or this month.
const firstYm = () => entries.reduce((a, t) => (t.date.slice(0, 7) < a ? t.date.slice(0, 7) : a), ym(TY, TM - 1));

const inMonth = (y, m) => entries.filter(t => t.date.startsWith(ym(y, m)));
const total = (list, type) => list.reduce((a, t) => a + (t.type === type ? toMain(t) : 0), 0);
// How many days of the month count as "so far": up to today in the current month, all days in a past month.
const elapsed = (y, m) => {
  const key = ym(y, m), now = ym(TY, TM - 1);
  return key < now ? daysIn(y, m) : key === now ? TD : 0;
};

/* ============ Theme ============ */
// Preference is 'system' (nothing stored), 'light' or 'dark'.
const themeBtn = $('#themeBtn');
const darkMQ = matchMedia('(prefers-color-scheme: dark)');
const themePref = () => { try { return localStorage.getItem('pulselog.theme') || 'system'; } catch (e) { return 'system'; } };
function applyTheme() {
  const pref = themePref();
  const t = pref === 'system' ? (darkMQ.matches ? 'dark' : 'light') : pref;
  document.documentElement.dataset.theme = t;
  themeBtn.querySelector('use').setAttribute('href', t === 'dark' ? '#i-sun' : '#i-moon');
  themeBtn.setAttribute('aria-label', t === 'dark' ? 'Switch to light mode' : 'Switch to dark mode');
  document.querySelector('meta[name="theme-color"]').content = t === 'dark' ? '#0e141b' : '#f3f5f8';
  const radio = document.querySelector(`#themeSeg input[value="${pref}"]`);
  if (radio) radio.checked = true;
}
function setTheme(pref) {
  try { pref === 'system' ? localStorage.removeItem('pulselog.theme') : localStorage.setItem('pulselog.theme', pref); } catch (e) { /* ignore */ }
  applyTheme();
}
themeBtn.addEventListener('click', () => setTheme(document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark'));
$('#themeSeg').addEventListener('change', e => setTheme(e.target.value));
darkMQ.addEventListener('change', applyTheme);
applyTheme();

/* ============ Charts ============ */
const niceMax = v => {
  if (v <= 0) return 1000;
  const p = 10 ** Math.floor(Math.log10(v));
  return [1, 1.4, 2, 3, 4, 5, 6, 8, 10].map(s => s * p).find(s => s >= v);
};

function plotFrame(max, cols, labels) {
  const ticks = [max, max / 2, 0];
  return `
    <div class="y-axis">${ticks.map((v, i) => `<span class="axis-label" style="top:${i * 50}%">${compact(v)}</span>`).join('')}</div>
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
  list.forEach(t => { if (t.type === 'expense') daily[+t.date.slice(8) - 1] += toMain(t); });
  const max = niceMax(Math.max(...daily));
  if (view.day == null || view.day > n) {
    // Default to the most recent day that has spending.
    view.day = daily.map((v, i) => (v ? i + 1 : 0)).filter(Boolean).pop() || n;
  }

  const cols = daily.map((v, i) => {
    const d = i + 1, on = d === view.day;
    return `<button type="button" class="col col-btn${on ? ' on' : ''}" data-day="${d}" aria-pressed="${on}"
      aria-label="${mon} ${d}: ${money(v)}"><span class="bar" style="--h:${(v / max) * 100}%"></span></button>`;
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
     <div class="tip" style="--x:${x}%;--h:${(v / max) * 100}%;--shift:${shift}"><span>${mon.toUpperCase()} ${view.day}</span><b>${money(v)}</b></div>`);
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
    <div class="col month-col${i === 5 ? ' on' : ''}" role="img" aria-label="${x.label}: spent ${money(x.spent)}, income ${money(x.inc)}">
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

  $('#sumInc').textContent = money(inc);
  $('#sumExp').textContent = money(exp);
  $('#sumBal').textContent = money(inc - exp);
  $('#heroAmount').textContent = money(exp);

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
  expenses.forEach(t => { daily[+t.date.slice(8) - 1] += toMain(t); });
  renderPulse(daily, n);
  $('#pulseRange').textContent = n ? `${MONTHS[m].toUpperCase()} 1–${n}` : '';

  // Reimbursements and upcoming bills
  const reimb = expenses.filter(t => t.tags.includes('reimbursable'));
  $('#reimbValue').textContent = reimb.length ? `${reimb.length} pending · ${money(total(reimb, 'expense'))}` : 'None pending';
  const isNow = ym(y, m) === ym(TY, TM - 1);
  const due = isNow ? RECURRING.filter(r => r.day > TD && !list.some(t => t.merchant === r.merchant)) : [];
  $('#recurValue').textContent = due.length ? `${due.length} upcoming · ${money(due.reduce((a, r) => a + conv(r.amount, 'KRW'), 0))}` : 'Nothing due';
  $('#recurSub').textContent = due.length ? `#recurring · next ${MONTHS[m]} ${due[0].day}` : '#recurring';

  // Budgets (blank cap or limit = unlimited)
  const cap = capMain(), used = cap ? exp / cap : 0;
  $('#budgetPct').textContent = cap ? `${Math.round(used * 100)}% used` : 'No limit';
  $('#budgetSpent').textContent = cap ? `${money(exp)} of ${money(cap)}` : `${money(exp)} spent`;
  $('#budgetMeter').hidden = $('#budgetAlert').hidden = !cap;
  const fill = $('#budgetFill');
  fill.style.width = `${Math.min(used, 1) * 100}%`;
  fill.className = 'meter-fill' + (used >= 1 ? ' over' : used >= ALERT ? ' warn' : '');
  const left = (cap || 0) - exp, rest = daysIn(y, m) - n;
  $('#budgetNote').textContent = !cap ? 'No overall limit set. Tap Edit to add one.' : left < 0 ? `${money(-left)} over budget`
    : rest > 0 && n > 0 ? `${money(left)} left  ·  ${money(left / rest)}/day for ${rest} days` : `${money(left)} left`;

  const byCat = CATS.expense.map(c => ({ ...c, limit: limitMain(c.id), amount: total(expenses.filter(t => t.cat === c.id), 'expense') }));
  $('#budgetRows').innerHTML = byCat.map(c => `
    <div class="budget-row${c.limit && c.amount > c.limit ? ' over' : ''}" style="--dot:${color(c.id)}">
      <span class="cat-name"><i class="dot"></i>${esc(c.name)}</span>
      <span class="track"${c.limit ? ` role="progressbar" aria-label="${esc(c.name)} budget" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${Math.round((c.amount / c.limit) * 100)}"` : ''}>
        <span style="width:${c.limit ? Math.min(c.amount / c.limit, 1) * 100 : 0}%"></span></span>
      <span class="muted-11">${money(c.amount)} / ${c.limit ? money(c.limit) : 'no limit'}</span>
    </div>`).join('');

  // Where it went
  const spentCats = byCat.filter(c => c.amount > 0).sort((a, b) => b.amount - a.amount);
  $('#catCount').textContent = `${spentCats.length} ${spentCats.length === 1 ? 'category' : 'categories'}`;
  $('#donutTotal').textContent = money(exp);
  renderDonut(spentCats, exp || 1);
  $('#catRows').innerHTML = spentCats.length ? spentCats.map(c => `
    <div class="cat-row">
      <span class="cat-name" style="--dot:${color(c.id)}"><i class="dot"></i>${esc(c.name)}</span>
      <span class="cat-amt"><b>${money(c.amount)}</b><span class="axis-label">${Math.round((c.amount / exp) * 100)}%</span></span>
    </div>`).join('') : '<span class="muted-12">No spending yet.</span>';

  // Highlights
  $('#avgValue').textContent = money(n ? exp / n : 0);
  $('#avgNote').textContent = `Across ${n} day${n === 1 ? '' : 's'}`;
  const big = expenses.reduce((a, t) => (!a || toMain(t) > toMain(a) ? t : a), null);
  const bigTile = $('#bigTile');
  bigTile.disabled = !big;
  bigTile.dataset.id = big ? big.id : '';
  bigTile.setAttribute('aria-label', big ? `Biggest expense: ${big.merchant}, ${money(big.amount, big.cur)}. Edit entry` : 'No expenses yet');
  $('#bigValue').textContent = big ? money(big.amount, big.cur) : '—';
  $('#bigNote').textContent = big ? `${big.merchant} · ${shortDate(big.date)}` : 'Nothing logged';

  renderDayPlot(list, y, m, n);
  renderMonthPlot(y, m);
}

/* ============ Transactions ============ */
const tx = { q: '', type: 'all', cat: 'all', scope: 'month', tag: '', view: 'daily', day: TD, open: false };
const WEEK = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const dayLabel = iso => { const d = new Date(iso + 'T00:00'); return `${WEEK[d.getDay()]}, ${MONTHS[d.getMonth()]} ${d.getDate()}`; };
const signed = n => (n > 0 ? '+' : '') + money(n);
const iconFor = t => t.tags.includes('coffee') ? 'coffee' : t.tags.includes('groceries') ? 'basket'
  : ({ housing: 'home', food: 'food', transport: 'train', shopping: 'bag', other: 'receipt' })[t.cat] || 'wallet';
const activeFilters = () => (tx.type !== 'all') + (tx.cat !== 'all') + (tx.scope !== 'month') + !!tx.tag;

function txFiltered() {
  const q = tx.q.trim().toLowerCase();
  const month = ym(view.y, view.m);
  return entries.filter(t =>
    (tx.scope === 'all' || t.date.startsWith(month)) &&
    (tx.type === 'all' || t.type === tx.type) &&
    (tx.cat === 'all' || t.cat === tx.cat) &&
    (!tx.tag || t.tags.includes(tx.tag)) &&
    (!q || [t.merchant, t.note, catOf(t.cat).name, ...t.tags.map(x => '#' + x), t.amount, plain(t.amount, t.cur), t.cur]
      .join(' ').toLowerCase().includes(q)));
}

const txRow = t => `
  <button type="button" class="tx-row" data-id="${esc(t.id)}" style="--dot:${color(t.cat)}">
    <span class="tx-ic"><svg class="ic ic-17"><use href="#i-${iconFor(t)}"/></svg></span>
    <span class="tx-main"><b>${esc(t.merchant)}</b>
      <span class="tx-meta"><i class="dot"></i>${esc(catOf(t.cat).name)}${t.tags[0] ? `<span class="hashtag">#${esc(t.tags[0])}</span>` : ''}</span></span>
    <span class="tx-amt ${t.type === 'income' ? 'c-inc' : 'c-exp'}">${t.type === 'income' ? '+' : '−'}${money(t.amount, t.cur)}${t.cur !== MAIN ? `<small class="tx-fx">≈ ${money(toMain(t))}</small>` : ''}</span>
    <svg class="ic ic-14"><use href="#i-right"/></svg>
  </button>`;

function dayGroup(date, list) {
  const net = total(list, 'income') - total(list, 'expense');
  return `<div class="day-group">
    <div class="day-head"><span>${dayLabel(date)}</span><span class="${net < 0 ? 'c-exp' : 'c-inc'}">${signed(net)}</span></div>
    <div class="tx-list">${list.map(txRow).join('')}</div></div>`;
}

const emptyCard = (title, text, clear) => `
  <div class="empty-card">
    <span class="empty-badge"><svg class="ic ic-18"><use href="#i-search"/></svg></span>
    <h3>${title}</h3><p>${text}</p>
    ${clear ? '<button type="button" class="btn-line" data-clear>Clear filters</button>' : ''}
  </div>`;

function renderTxBody() {
  const list = txFiltered().sort((a, b) => b.date.localeCompare(a.date) || b.id.localeCompare(a.id));
  const filtered = tx.q.trim() || activeFilters();
  const body = $('#txBody');

  if (tx.view === 'cal') {
    const { y, m } = view, n = elapsed(y, m), month = ym(y, m);
    const spend = Array(daysIn(y, m) + 1).fill(0);
    list.forEach(t => { if (t.type === 'expense' && t.date.startsWith(month)) spend[+t.date.slice(8)] += toMain(t); });
    if (tx.day > daysIn(y, m)) tx.day = n || 1;
    const lead = (new Date(y, m, 1).getDay() + 6) % 7;              // Monday-first
    const cells = lead + daysIn(y, m), trail = (7 - (cells % 7)) % 7;
    const blank = '<span class="cal-blank" aria-hidden="true">·</span>';
    const days = Array.from({ length: daysIn(y, m) }, (_, i) => {
      const d = i + 1;
      return `<button type="button" class="cal-day${d <= n ? ' past' : ''}" data-cal="${d}" aria-pressed="${d === tx.day}"
        aria-label="${MONTHS[m]} ${d}${spend[d] ? `, spent ${money(spend[d])}` : ''}">${d}${spend[d] ? `<small>${compact(spend[d])}</small>` : ''}</button>`;
    }).join('');
    const iso = `${month}-${pad(tx.day)}`;
    const dayList = list.filter(t => t.date === iso);
    body.innerHTML = `
      <div class="calendar">
        <div class="cal-grid">${['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map(d => `<span class="cal-dow">${d}</span>`).join('')}
          ${blank.repeat(lead)}${days}${blank.repeat(trail)}</div>
        <div class="cal-key"><i class="dot dot-acc"></i>Daily spending  ·  ${MAIN}</div>
      </div>
      ${dayList.length ? dayGroup(iso, dayList) : `<p class="muted-12 empty">Nothing logged on ${MONTHS[m]} ${tx.day}.</p>`}`;
    return;
  }

  if (!list.length) {
    body.innerHTML = filtered ? emptyCard('No entries match these filters', 'Try clearing your filters to see more entries.', true)
      : emptyCard('No entries this month', 'Tap Add entry to log your first one.', false);
    return;
  }
  const byDay = new Map();
  list.forEach(t => (byDay.get(t.date) || byDay.set(t.date, []).get(t.date)).push(t));
  body.innerHTML = `<div class="section-head"><h2>Daily activity</h2><span class="muted-11">${filtered ? `${list.length} found · ` : ''}Latest first</span></div>` +
    [...byDay].map(([d, l]) => dayGroup(d, l)).join('');
}

function renderTx() {
  // Tag chips: the two workflow tags first, then the most used ones.
  const freq = {};
  entries.forEach(t => t.tags.forEach(x => { freq[x] = (freq[x] || 0) + 1; }));
  const chips = [...new Set(['reimbursable', 'recurring', ...Object.keys(freq).sort((a, b) => freq[b] - freq[a])])].slice(0, 8);
  $('#tagChips').innerHTML = chips.map(x => `<button type="button" class="chip" data-tag="${esc(x)}" aria-pressed="${tx.tag === x}">#${esc(x)}${tx.tag === x ? '<svg class="ic"><use href="#i-close"/></svg>' : ''}</button>`).join('');
  const count = activeFilters();
  $('#filterCount').hidden = !count;
  $('#filterCount').textContent = count;
  document.querySelectorAll('.view-switch [data-view]').forEach(b => b.setAttribute('aria-selected', b.dataset.view === tx.view));
  renderTxBody();
}

$('#fltCat').innerHTML = '<option value="all">All categories</option>' + ALL_CATS.map(c => `<option value="${c.id}">${esc(c.name)}</option>`).join('');
$('#q').addEventListener('input', e => { tx.q = e.target.value; renderTxBody(); });
$('#filterBtn').addEventListener('click', e => {
  tx.open = !tx.open;
  e.currentTarget.setAttribute('aria-expanded', tx.open);
  $('#filterPanel').hidden = !tx.open;
});
$('#filterPanel').addEventListener('change', e => {
  tx[{ fltType: 'type', fltCat: 'cat', fltScope: 'scope' }[e.target.id]] = e.target.value;
  renderTx();
});
$('#tagChips').addEventListener('click', e => {
  const c = e.target.closest('[data-tag]');
  if (!c) return;
  tx.tag = tx.tag === c.dataset.tag ? '' : c.dataset.tag;
  renderTx();
  $(`#tagChips [data-tag="${CSS.escape(c.dataset.tag)}"]`).focus();
});
document.querySelector('.view-switch').addEventListener('click', e => {
  const b = e.target.closest('[data-view]');
  if (b) { tx.view = b.dataset.view; renderTx(); }
});
$('#txBody').addEventListener('click', e => {
  const row = e.target.closest('[data-id]'), day = e.target.closest('[data-cal]');
  if (row) openSheet(byId(row.dataset.id));
  else if (day) { tx.day = +day.dataset.cal; renderTxBody(); $(`[data-cal="${tx.day}"]`).focus(); }
  else if (e.target.closest('[data-clear]')) {
    Object.assign(tx, { q: '', type: 'all', cat: 'all', scope: 'month', tag: '' });
    $('#q').value = ''; $('#fltType').value = 'all'; $('#fltCat').value = 'all'; $('#fltScope').value = 'month';
    renderTx();
  }
});

/* ============ Report ============ */
const accSum = side => accounts.reduce((a, x) => a + (x.side === side ? conv(accBal(x), x.cur) : 0), 0);
function renderReport() {
  const assets = accSum('asset'), liab = accSum('liability');
  $('#nwValue').textContent = money(assets - liab);
  $('#assetsValue').textContent = money(assets);
  $('#liabValue').textContent = money(liab);
  $('#accCount').textContent = `${accounts.length} account${accounts.length === 1 ? '' : 's'}`;
  $('#accGroups').innerHTML = [['asset', 'Assets', 'var(--inc)'], ['liability', 'Liabilities', 'var(--exp)']].map(([side, title, c]) => {
    const list = accounts.filter(a => a.side === side);
    if (!list.length) return '';
    return `<div class="acc-group" style="--dot:${c}">
      <div class="acc-group-head"><h3>${title}</h3><span class="muted-11">${list.length} account${list.length === 1 ? '' : 's'}</span></div>
      ${list.map(a => `<button type="button" class="acc-row" data-acc="${esc(a.id)}">
        <span class="acc-badge"><svg class="ic ic-18"><use href="#i-${KINDS[a.kind].icon}"/></svg></span>
        <span class="acc-text"><b>${esc(a.name)}</b><span>${KINDS[a.kind].label} · ${a.cur}</span></span>
        <span class="acc-amt" style="color:${c}">${money(accBal(a), a.cur)}${a.cur !== MAIN ? `<small class="tx-fx">≈ ${money(conv(accBal(a), a.cur))}</small>` : ''}</span></button>`).join('')}
    </div>`;
  }).join('') || emptyCard('No accounts yet', 'Add an account to track your net worth.', false);
}
$('#accGroups').addEventListener('click', e => { const r = e.target.closest('[data-acc]'); if (r) openAcc(accounts.find(a => a.id === r.dataset.acc)); });
document.querySelectorAll('[data-add-account]').forEach(b => b.addEventListener('click', () => openAcc()));

/* ============ Profile ============ */
function ageOn(iso, on = TODAY) {
  const [y, m, d] = iso.split('-').map(Number), [ty, tm, td] = on.split('-').map(Number);
  return ty - y - (tm < m || (tm === m && td < d) ? 1 : 0);
}
function renderProfile() {
  $('#profileAccCount').textContent = `${accounts.length} account${accounts.length === 1 ? '' : 's'}`;
  $('#birth').value = birth;
  $('#birth').max = TODAY;
  $('#age').textContent = birth ? `· ${ageOn(birth)} yrs` : 'Not set';
  document.querySelector(`input[name="currency"][value="${MAIN}"]`).checked = true;
  const session = lsGet(SESSION_KEY);
  $('#userName').textContent = session && session !== 'offline' ? session : 'You';
  $('#userSub').textContent = session && session !== 'offline' ? 'Local account · data stays in this browser' : 'Offline · data stays in this browser';
  // Say exactly how conversion works: one latest rate for every entry, whatever its date.
  const per = CURS.filter(c => c !== MAIN).map(c => { const u = c === 'JPY' ? 100 : 1; return `${u} ${c} = ${money(conv(u, c))}`; }).join(' · ');
  $('#rateNote').textContent = `${per}. ${rateInfo.date ? `ECB rates from ${rateInfo.date}` : 'Built-in approximate rates (offline)'}. ` +
    'Every entry converts at these latest rates, whatever its date. Saved amounts never change.';
}
// Main currency only changes how totals are shown; stored amounts never change.
$('#curSeg').addEventListener('change', e => {
  MAIN = e.target.value;
  try { localStorage.setItem(MAIN_KEY, MAIN); } catch (err) { /* ignore */ }
  render();
});
// Free ECB rates via Frankfurter (no key). Keep the last good set for offline use.
fetch('https://api.frankfurter.dev/v1/latest?base=EUR&symbols=USD,KRW,JPY')
  .then(r => (r.ok ? r.json() : Promise.reject(r.status)))
  .then(d => {
    const rates = { EUR: 1, ...d.rates };
    if (!okRates(rates) || !/^\d{4}-\d{2}-\d{2}$/.test(d.date)) return;
    rateInfo = { rates, date: d.date };
    try { localStorage.setItem(RATE_KEY, JSON.stringify(rateInfo)); } catch (e) { /* ignore */ }
    render();
  })
  .catch(() => { /* offline: keep cached or fallback rates */ });
$('#toReport').addEventListener('click', () => setPage('report'));
$('#birth').addEventListener('change', e => {
  clearErrors();
  const err = checkDate(e.target.value, 'birthdate');
  if (err) { invalid(e.target, '#eBirth', err); e.target.value = birth; return; }
  birth = e.target.value;
  try { localStorage.setItem(BIRTH_KEY, birth); } catch (err) { /* ignore */ }
  renderProfile();
});
$('#birth').closest('.birth').addEventListener('click', () => openPicker($('#birth')));

function download(name, text, type) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([text], { type }));
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
// Quote for CSV, and defuse cells a spreadsheet would run as a formula.
const csvCell = v => { let s = String(v ?? ''); if (/^[=+\-@]/.test(s)) s = "'" + s; return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
const say = msg => { $('#dataMsg').textContent = msg; };
$('#exportCsv').addEventListener('click', () => {
  const accName = id => (accounts.find(a => a.id === id) || {}).name || '';
  const rows = [['date', 'type', 'category', 'merchant', 'amount', 'currency', 'amount_' + MAIN.toLowerCase(), 'account', 'tags', 'note'],
    ...[...entries].sort((a, b) => a.date.localeCompare(b.date)).map(t => [t.date, t.type, catOf(t.cat).name, t.merchant, t.amount, t.cur,
      roundCur(toMain(t), MAIN), accName(t.acc), t.tags.map(x => '#' + x).join(' '), t.note])];
  download('pulselog-entries.csv', '﻿' + rows.map(r => r.map(csvCell).join(',')).join('\n'), 'text/csv');
  say(`Exported ${entries.length} entries.`);
});
$('#backupJson').addEventListener('click', () => {
  download('pulselog-backup.json', JSON.stringify({ app: 'pulselog', version: 2, main: MAIN, entries, accounts, budgets, birth }, null, 2), 'application/json');
  say('Backup downloaded.');
});

// Restore only accepts well-formed records, so a bad file can't break the app.
const okEntry = t => t && /^\d{4}-\d{2}-\d{2}$/.test(t.date) && (t.type === 'expense' || t.type === 'income') &&
  Number.isFinite(t.amount) && t.amount > 0 && typeof t.merchant === 'string' && ALL_CATS.some(c => c.id === t.cat) &&
  (t.cur == null || CURS.includes(t.cur)) && (t.acc == null || typeof t.acc === 'string');
const okAcc = a => a && typeof a.name === 'string' && (a.side === 'asset' || a.side === 'liability') &&
  Number.isFinite(a.opening ?? a.balance) && Object.hasOwn(KINDS, a.kind) && (a.cur == null || CURS.includes(a.cur));
$('#restoreBtn').addEventListener('click', () => $('#restoreFile').click());
$('#restoreFile').addEventListener('change', async e => {
  const file = e.target.files[0];
  e.target.value = '';
  if (!file) return;
  try {
    const data = JSON.parse(await file.text());
    const list = Array.isArray(data) ? data : data.entries;
    if (!Array.isArray(list) || !list.length || !list.every(okEntry)) throw new Error('bad');
    entries = list.map((t, i) => ({ id: String(t.id || 'r' + i), date: t.date, type: t.type, cat: t.cat, merchant: t.merchant.slice(0, 60),
      amount: roundCur(t.amount, t.cur || 'KRW'), cur: t.cur || 'KRW', acc: t.acc || '', tags: Array.isArray(t.tags) ? t.tags.map(String) : [], note: String(t.note || '') }));
    if (Array.isArray(data.accounts) && data.accounts.every(okAcc)) accounts = data.accounts.map((a, i) => ({ ...a, id: String(a.id || 'ra' + i) }));
    if (CURS.includes(data.main)) { MAIN = data.main; try { localStorage.setItem(MAIN_KEY, MAIN); } catch (err) { /* ignore */ } }
    migrate();
    if (okBudgets(data.budgets)) { budgets = data.budgets; persistBud(); }
    if (typeof data.birth === 'string' && !checkDate(data.birth)) { birth = data.birth; try { localStorage.setItem(BIRTH_KEY, birth); } catch (err) { /* ignore */ } }
    persist(); persistAcc(); render();
    say(`Restored ${entries.length} entries and ${accounts.length} accounts.`);
  } catch (err) {
    say('That file isn\'t a PulseLog backup, so nothing was changed.');
  }
});

/* ============ Login / Sign-up & setup (local only) ============ */
// shortcut: a local, single-account gate for this browser, not real authentication; add a backend before any syncing.
const USER_KEY = 'pulselog.v2.user', SESSION_KEY = 'pulselog.v2.session', SETUP_KEY = 'pulselog.v2.setup';
function lsGet(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }
function lsSet(k, v) { try { v == null ? localStorage.removeItem(k) : localStorage.setItem(k, v); } catch (e) { /* ignore */ } }
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const hex = buf => [...new Uint8Array(buf)].map(b => b.toString(16).padStart(2, '0')).join('');
const hashPass = async (salt, pass) => hex(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`${salt}:${pass}`)));
const authForm = $('#authForm'), setupForm = $('#setupForm');
const modeVal = () => authForm.elements.mode.value;

function showGate() {
  const gate = !lsGet(SESSION_KEY) ? 'auth' : !lsGet(SETUP_KEY) ? 'setup' : '';
  if (gate) document.body.dataset.gate = gate; else delete document.body.dataset.gate;
  $('#authView').hidden = gate !== 'auth';
  $('#setupView').hidden = gate !== 'setup';
  if (gate === 'auth') { syncMode(); $('#auEmail').focus(); }
  if (gate === 'setup') { $('#suBirth').value = birth; setupForm.elements.sucur.value = MAIN; paintSetup(); }
  if (!gate) setPage('dash');
}
function syncMode() {
  const up = modeVal() === 'signup';
  clearErrors();
  $('#confirmField').hidden = !up;
  $('#auPass').autocomplete = up ? 'new-password' : 'current-password';
  $('#authSubmit span').textContent = up ? 'Create account' : 'Continue';
}
authForm.addEventListener('change', e => { if (e.target.name === 'mode') syncMode(); });
authForm.addEventListener('click', e => {
  const eye = e.target.closest('[data-eye]');
  if (!eye) return;
  const input = eye.parentElement.querySelector('input'), show = input.type === 'password';
  input.type = show ? 'text' : 'password';
  eye.setAttribute('aria-pressed', show);
  eye.setAttribute('aria-label', show ? 'Hide password' : 'Show password');
});
authForm.addEventListener('submit', async e => {
  e.preventDefault();
  clearErrors();
  const up = modeVal() === 'signup';
  const email = $('#auEmail').value.trim().toLowerCase(), pass = $('#auPass').value;
  const bad = [
    !EMAIL_RE.test(email) && invalid($('#auEmail'), '#eAuEmail', 'Enter a valid email, like name@example.com.'),
    !pass ? invalid($('#auPass'), '#eAuPass', 'Enter your password.')
      : up && pass.length < 8 && invalid($('#auPass'), '#eAuPass', 'Use at least 8 characters.'),
    up && $('#auPass2').value !== pass && invalid($('#auPass2'), '#eAuPass2', 'Passwords don\'t match.'),
  ].find(Boolean);
  if (bad) { bad.focus(); return; }
  if (!window.crypto || !crypto.subtle) { invalid($('#auPass'), '#eAuPass', 'This browser can\'t keep a local account here. Use Continue offline instead.'); return; }

  let user = null;
  try { user = JSON.parse(lsGet(USER_KEY)); } catch (err) { /* treat as none */ }
  if (up) {
    if (user && user.email) { invalid($('#auEmail'), '#eAuEmail', 'This browser already has a local account. Sign in instead.').focus(); return; }
    const salt = hex(crypto.getRandomValues(new Uint8Array(16)));
    lsSet(USER_KEY, JSON.stringify({ email, salt, hash: await hashPass(salt, pass) }));
    lsSet(SETUP_KEY, null);
  } else {
    if (!user || user.email !== email) { invalid($('#auEmail'), '#eAuEmail', 'No local account with this email on this browser.').focus(); return; }
    if (await hashPass(user.salt, pass) !== user.hash) { invalid($('#auPass'), '#eAuPass', 'Incorrect password. Try again.').focus(); return; }
  }
  authForm.reset();
  lsSet(SESSION_KEY, email);
  showGate();
});
$('#offlineBtn').addEventListener('click', () => { authForm.reset(); lsSet(SESSION_KEY, 'offline'); showGate(); });
$('#signOut').addEventListener('click', () => { lsSet(SESSION_KEY, null); showGate(); });

// Setup: birthdate typed as YYYY-MM-DD, with the age shown live once the date is valid.
const CUR_NAMES = { KRW: 'Korean won', USD: 'US dollar', EUR: 'Euro', JPY: 'Japanese yen' };
function paintSetup(showErr) {
  const v = $('#suBirth').value, err = v && checkDate(v, 'date');
  clearErrors();
  if (err && (showErr || v.length === 10)) invalid($('#suBirth'), '#eSuBirth', err);
  $('#suAge').innerHTML = v && !err ? `${ageOn(v)}<small>yrs</small>` : '—';
  const cur = setupForm.elements.sucur.value;
  $('#suCurNote').textContent = `${CUR_NAMES[cur]} (${sym(cur)}) · Used for totals across PulseLog.`;
}
$('#suBirth').addEventListener('input', e => {
  const d = e.target.value.replace(/\D/g, '').slice(0, 8);
  e.target.value = [d.slice(0, 4), d.slice(4, 6), d.slice(6)].filter(Boolean).join('-');
  paintSetup();
});
$('#suBirth').addEventListener('blur', () => paintSetup(true));
// Calendar button opens the browser's date picker; typing YYYY-MM-DD still works.
const openPicker = input => { try { input.showPicker(); } catch (e) { input.focus(); } };
$('#suCal').addEventListener('click', () => {
  const pk = $('#suPicker');
  pk.max = TODAY;
  pk.value = checkDate($('#suBirth').value) ? '' : $('#suBirth').value;
  openPicker(pk);
});
$('#suPicker').addEventListener('change', e => { $('#suBirth').value = e.target.value; paintSetup(true); });
setupForm.addEventListener('change', e => { if (e.target.name === 'sucur') paintSetup(); });
setupForm.addEventListener('submit', e => {
  e.preventDefault();
  const v = $('#suBirth').value;
  if (v && checkDate(v, 'date')) { paintSetup(true); $('#suBirth').focus(); return; }
  birth = v;
  lsSet(BIRTH_KEY, birth || null);
  MAIN = setupForm.elements.sucur.value;
  lsSet(MAIN_KEY, MAIN);
  lsSet(SETUP_KEY, '1');
  showGate();
});
$('#suSkip').addEventListener('click', () => { lsSet(SETUP_KEY, '1'); showGate(); });

/* ============ Pages ============ */
const PAGES = {
  dash: { render: () => renderDash() },
  tx: { title: 'Transactions', sub: 'Every entry, in one place.', add: true, render: () => renderTx() },
  report: { title: 'Report', sub: 'Track your net worth and account balances.', render: () => renderReport() },
  profile: { title: 'Profile', sub: 'Manage your accounts, preferences, and data.', render: () => renderProfile() },
};

function render() {
  const { y, m, page } = view, cfg = PAGES[page];
  $('#monthLabel').textContent = `${MONTHS_LONG[m]} ${y}`;
  $('#mainCur').textContent = $('#nwCur').textContent = MAIN;
  $('#prevMonth').disabled = ym(y, m) <= firstYm();
  $('#nextMonth').disabled = ym(y, m) >= ym(TY, TM - 1);
  Object.keys(PAGES).forEach(p => { $(`#page-${p}`).hidden = p !== page; });
  $('#pageHead').hidden = page === 'dash';
  $('#pageTitle').textContent = cfg.title || '';
  $('#pageSub').textContent = cfg.sub || '';
  $('#headAdd').hidden = !cfg.add;
  document.querySelector('.fab-area').hidden = page !== 'dash';
  // The month switcher sits in the header on Dashboard and under the controls on Transactions.
  const bar = $('#monthBar');
  bar.hidden = page !== 'dash' && page !== 'tx';
  (page === 'tx' ? $('#txMonthSlot') : $('.top')).append(bar);
  cfg.render();
}

function setPage(page) {
  view.page = page;
  document.querySelectorAll('.tab').forEach(t => {
    if (t.dataset.page === page) t.setAttribute('aria-current', 'page'); else t.removeAttribute('aria-current');
  });
  render();
  window.scrollTo(0, 0);
}

/* ============ Navigation ============ */
function goMonth(step) {
  const d = new Date(view.y, view.m + step, 1);
  view.y = d.getFullYear(); view.m = d.getMonth(); view.day = null;
  tx.day = elapsed(view.y, view.m) || 1;
  render();
}
$('#prevMonth').addEventListener('click', () => goMonth(-1));
$('#nextMonth').addEventListener('click', () => goMonth(1));
document.querySelectorAll('.tab').forEach(tab => tab.addEventListener('click', () => setPage(tab.dataset.page)));

$('#dayPlot').addEventListener('click', e => {
  const col = e.target.closest('[data-day]');
  if (!col) return;
  view.day = +col.dataset.day;
  renderDayPlot(inMonth(view.y, view.m), view.y, view.m, elapsed(view.y, view.m));
  $(`#dayPlot [data-day="${view.day}"]`).focus();
});

const byId = id => entries.find(t => t.id === id);
$('#bigTile').addEventListener('click', e => { const t = byId(e.currentTarget.dataset.id); if (t) openSheet(t); });
$('#addBtn').addEventListener('click', () => openSheet());
$('#headAdd').addEventListener('click', () => openSheet());

/* ============ Bottom sheets (shared) ============ */
function openDialog(d) {
  d.opener = document.activeElement;   // per dialog, so stacked sheets each return focus
  d.classList.remove('closing');
  d.style.transform = '';
  d.showModal();
}
function closeDialog(d) {
  if (!d.open || d.classList.contains('closing')) return;
  d.classList.add('closing');
  const done = () => { d.classList.remove('closing'); d.close(); };
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) done();
  else d.addEventListener('animationend', done, { once: true });
}
// Second tap confirms, instead of a browser dialog.
function twoTap(btn, onConfirm) {
  const label = btn.querySelector('span');
  const idle = label.textContent;
  btn.disarm = () => { clearTimeout(btn.timer); btn.classList.remove('confirm'); label.textContent = idle; };
  btn.addEventListener('click', () => {
    if (!btn.classList.contains('confirm')) {
      btn.classList.add('confirm');
      label.textContent = 'Tap again to confirm';
      btn.timer = setTimeout(btn.disarm, 3000);
      return;
    }
    btn.disarm();
    onConfirm();
  });
}
document.querySelectorAll('dialog.sheet').forEach(d => {
  d.addEventListener('close', () => { if (d.opener && d.opener.isConnected) d.opener.focus(); });
  d.addEventListener('cancel', e => { e.preventDefault(); closeDialog(d); });   // Esc
  d.addEventListener('click', e => { if (e.target === d) closeDialog(d); });    // scrim
  d.querySelectorAll('[data-close]').forEach(b => b.addEventListener('click', () => closeDialog(d)));

  // Drag the handle down to dismiss.
  const handle = d.querySelector('.handle-area');
  let dragY = null;
  handle.addEventListener('pointerdown', e => { dragY = e.clientY; handle.setPointerCapture(e.pointerId); d.style.transition = 'none'; });
  handle.addEventListener('pointermove', e => { if (dragY != null) d.style.transform = `translateY(${Math.max(0, e.clientY - dragY)}px)`; });
  handle.addEventListener('pointerup', e => {
    if (dragY == null) return;
    const moved = e.clientY - dragY;
    dragY = null;
    d.style.transition = 'transform .2s ease';
    if (moved > 90) d.close();   // already off-screen: skip the slide-out animation
    d.style.transform = '';
  });
});

/* ============ Entry sheet ============ */
const sheet = $('#sheet'), form = $('#entryForm');
const f = {
  amount: $('#fAmount'), merchant: $('#fMerchant'), date: $('#fDate'), cat: $('#fCat'),
  catDot: $('#fCatDot'), tag: $('#fTag'), tagList: $('#tagList'), note: $('#fNote'),
  cur: $('#fCur'), acc: $('#fAcc'),
};
f.cur.innerHTML = $('#aCur').innerHTML = CURS.map(c => `<option value="${c}">${c}</option>`).join('');
let editing = null, tags = [];

const typeVal = () => form.elements.type.value;
const parseAmount = (s, cur) => roundCur(parseFloat(String(s).replace(/,/g, '')) || 0, cur);
// Live formatting while typing: thousands commas, and up to 2 decimals for USD/EUR.
function typed(input, cur) {
  const [i, ...d] = input.value.replace(/[^\d.]/g, '').split('.');
  const int = i.replace(/^0+(?=\d)/, '').slice(0, 12);
  const head = int ? Number(int).toLocaleString('en-US') : d.length && DEC(cur) ? '0' : '';
  input.value = DEC(cur) && d.length ? `${head}.${d.join('').slice(0, 2)}` : head;
}
function setCur(cur) {
  const n = parseAmount(f.amount.value, f.cur.value);
  f.cur.value = cur;
  $('#fSym').textContent = sym(cur);
  f.amount.inputMode = DEC(cur) ? 'decimal' : 'numeric';
  if (n) f.amount.value = plain(roundCur(n, cur), cur);
}
function fillAccs(selected) {
  f.acc.innerHTML = '<option value="">No account</option>' +
    accounts.map(a => `<option value="${esc(a.id)}">${esc(a.name)} · ${a.cur}</option>`).join('');
  f.acc.innerHTML += '<option value="__new">+ Add account…</option>';
  f.acc.value = accounts.some(a => a.id === selected) ? selected : '';
  f.acc.dataset.prev = f.acc.value;
}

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
  document.querySelectorAll('.field.invalid').forEach(x => x.classList.remove('invalid'));
  document.querySelectorAll('.err').forEach(x => (x.textContent = ''));
  document.querySelectorAll('[aria-invalid]').forEach(x => x.removeAttribute('aria-invalid'));
}

// Smart pick: the latest bill tagged #recurring, ready to log again with one tap.
const repeatPick = () => entries
  .filter(t => t.type === 'expense' && t.tags.includes('recurring') && t.date <= TODAY)
  .sort((a, b) => b.date.localeCompare(a.date))[0];

function fill(t) {
  form.elements.type.value = t.type;
  fillAccs(t.acc);
  const acc = accounts.find(a => a.id === f.acc.value);
  f.cur.value = t.cur || (acc ? acc.cur : MAIN);
  setCur(f.cur.value);
  f.amount.value = t.amount ? plain(t.amount, f.cur.value) : '';
  f.merchant.value = t.merchant || '';
  f.date.value = t.date || TODAY;
  f.date.max = TODAY;
  fillCats(t.type, t.cat);
  tags = [...(t.tags || [])];
  paintTags();
  f.note.value = t.note || '';
}

function openSheet(t) {
  editing = t || null;
  clearErrors();
  delBtn.disarm();
  // New entries start on the account used last, so a run of entries abroad keeps its currency.
  const last = entries[entries.length - 1];
  fill(t || { type: 'expense', acc: last ? last.acc : '', date: ym(view.y, view.m) === ym(TY, TM - 1) ? TODAY : `${ym(view.y, view.m)}-01` });

  $('#sheetTitle').textContent = t ? 'Edit entry' : 'Add entry';
  $('#sheetSub').textContent = t ? 'Update the details for this transaction.' : 'Log an expense or income in seconds.';
  $('#saveBtn').innerHTML = t ? 'Save changes' : '<svg class="ic ic-17"><use href="#i-plus"/></svg>Save entry';
  $('#deleteBtn').hidden = !t;

  const pick = !t && repeatPick();
  $('#repeat').hidden = !pick;
  if (pick) {
    $('#repeatName').textContent = pick.merchant;
    $('#repeatAmount').textContent = money(pick.amount, pick.cur);
    $('#repeatSub').textContent = [catOf(pick.cat).name, ...pick.tags.map(x => '#' + x)].join(' · ');
    $('#repeatUse').onclick = () => { fill({ ...pick, date: f.date.value }); f.amount.focus(); };
  }

  openDialog(sheet);
  (t ? f.merchant : f.amount).focus();
}

const closeSheet = () => closeDialog(sheet);
sheet.addEventListener('close', () => { editing = null; });

form.addEventListener('change', e => {
  if (e.target.name === 'type') fillCats(typeVal(), f.cat.value);
  if (e.target === f.cat) syncCat();
  if (e.target === f.cur) setCur(f.cur.value);
  if (e.target === f.acc && f.acc.value === '__new') {
    // Open the New account sheet over the entry; the entry keeps what's typed and picks the new account on save.
    f.acc.value = f.acc.dataset.prev || '';
    openAcc(null, a => { fillAccs(a.id); setCur(a.cur); });
  } else if (e.target === f.acc) {
    f.acc.dataset.prev = f.acc.value;
    const a = accounts.find(x => x.id === f.acc.value);
    if (a) setCur(a.cur);
  }
});
f.amount.addEventListener('input', () => typed(f.amount, f.cur.value));
f.tag.addEventListener('keydown', e => {
  if (['Enter', ',', ' '].includes(e.key)) { e.preventDefault(); addTag(f.tag.value); }
  else if (e.key === 'Backspace' && !f.tag.value && tags.length) { tags.pop(); paintTags(); }
});
f.date.addEventListener('click', () => openPicker(f.date));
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
  const cur = f.cur.value, amount = parseAmount(f.amount.value, cur);
  const merchant = f.merchant.value.trim();
  const bad = [
    !amount && invalid(f.amount, '#eAmount', `Enter an amount above ${money(0, cur)}.`),
    !merchant && invalid(f.merchant, '#eMerchant', 'Add a merchant or source.'),
    !f.cat.value && invalid(f.cat, '#eCat', 'Pick a category.'),
    checkDate(f.date.value) && invalid(f.date, '#eDate', checkDate(f.date.value) === 'This date is in the future.' ? 'Pick today or an earlier date.' : 'Pick a valid date.'),
  ].find(Boolean);
  if (bad) { bad.focus(); return; }

  const data = { type: typeVal(), amount, cur, acc: f.acc.value, merchant, date: f.date.value, cat: f.cat.value, tags: [...tags], note: f.note.value.trim() };
  if (editing) Object.assign(editing, data);
  else entries.push({ id: 'u' + Date.now().toString(36), ...data });
  persist();

  // Jump to the month the entry landed in (clamped to the months the app shows).
  const [ey, em] = data.date.split('-').map(Number);
  if (ym(ey, em - 1) <= ym(TY, TM - 1)) { view.y = ey; view.m = em - 1; }
  render();
  closeSheet();
});

const delBtn = $('#deleteBtn');
twoTap(delBtn, () => {
  if (!editing) return;
  entries = entries.filter(t => t !== editing);
  persist();
  render();
  closeSheet();
});

/* ============ Account sheet ============ */
const accSheet = $('#accSheet'), accForm = $('#accForm');
const accDel = $('#accDelete');
let accEditing = null;
const sideVal = () => accForm.elements.side.value;
function fillKinds(side, kind) {
  const opts = Object.entries(KINDS).filter(([, k]) => k.side === side);
  $('#aKind').innerHTML = opts.map(([id, k]) => `<option value="${id}">${k.label}</option>`).join('');
  $('#aKind').value = opts.some(([id]) => id === kind) ? kind : opts[0][0];
}
let accSaved = null;
function openAcc(a, onSaved) {
  accEditing = a || null;
  accSaved = onSaved || null;
  clearErrors();
  accForm.elements.side.value = a ? a.side : 'asset';
  fillKinds(accForm.elements.side.value, a && a.kind);
  $('#aName').value = a ? a.name : '';
  $('#aCur').value = a ? a.cur : MAIN;
  syncAccCur();
  $('#aBalance').value = a ? plain(a.opening, a.cur) : '';
  const linked = a ? entries.filter(t => t.acc === a.id).length : 0;
  $('#aNow').textContent = linked ? `Now ${money(accBal(a), a.cur)} after ${linked} linked ${linked === 1 ? 'entry' : 'entries'}.` : 'Entries you link to this account update its balance.';
  $('#accTitle').textContent = a ? 'Edit account' : 'New account';
  $('#accSub').textContent = a ? 'Update the account details used in your net worth.' : 'Add an account to your net worth.';
  accDel.disarm();
  accDel.hidden = !a;
  openDialog(accSheet);
  $('#aName').focus();
}
function syncAccCur() {
  const cur = $('#aCur').value;
  $('#aSym').textContent = sym(cur);
  $('#aBalance').inputMode = DEC(cur) ? 'decimal' : 'numeric';
  typed($('#aBalance'), cur);
}
accForm.addEventListener('change', e => {
  if (e.target.name === 'side') fillKinds(sideVal(), $('#aKind').value);
  if (e.target.id === 'aCur') syncAccCur();
});
$('#aBalance').addEventListener('input', e => typed(e.target, $('#aCur').value));
accForm.addEventListener('submit', e => {
  e.preventDefault();
  clearErrors();
  const name = $('#aName').value.trim();
  if (!name) { invalid($('#aName'), '#eAName', 'Give the account a name.').focus(); return; }
  const cur = $('#aCur').value;
  const data = { name, side: sideVal(), kind: $('#aKind').value, cur, opening: parseAmount($('#aBalance').value, cur) };
  if (accEditing) Object.assign(accEditing, data);
  else accounts.push({ id: 'ua' + Date.now().toString(36), ...data });
  if (accSaved) accSaved(accEditing || accounts[accounts.length - 1]);
  persistAcc();
  render();
  closeDialog(accSheet);
});
twoTap(accDel, () => {
  if (!accEditing) return;
  accounts = accounts.filter(a => a !== accEditing);
  persistAcc();
  render();
  closeDialog(accSheet);
});

/* ============ Budgets sheet ============ */
const budSheet = $('#budSheet'), budForm = $('#budForm'), budClear = $('#budClear');
const asField = v => (v == null ? '' : plain(roundCur(v, MAIN), MAIN));
function fillBudgets(cap, limit) {
  clearErrors();
  $('#bSym').textContent = sym(MAIN);
  $('#bCap').value = asField(cap);
  $('#bRows').innerHTML = CATS.expense.map(c => `
    <div class="limit-row" style="--dot:${color(c.id)}">
      <label class="cat-name" for="bl-${c.id}"><i class="dot"></i>${esc(c.name)}</label>
      <span class="input money"><span aria-hidden="true">${esc(sym(MAIN))}</span>
        <input id="bl-${c.id}" data-cat="${c.id}" autocomplete="off" placeholder="No limit" value="${asField(limit(c.id))}"></span>
    </div>`).join('');
  budForm.querySelectorAll('input').forEach(i => { i.inputMode = DEC(MAIN) ? 'decimal' : 'numeric'; });
}
function openBudgets() {
  budClear.disarm();
  fillBudgets(capMain(), limitMain);
  openDialog(budSheet);
  $('#bCap').focus();
}
$('#editBudgets').addEventListener('click', openBudgets);
$('#bSuggest').addEventListener('click', () => {
  const sg = suggestedBudgets();
  fillBudgets(conv(sg.cap, sg.cur), id => conv(sg.cats[id], sg.cur));
});
budForm.addEventListener('input', e => { if (e.target.matches('input')) typed(e.target, MAIN); });
budForm.addEventListener('submit', e => {
  e.preventDefault();
  clearErrors();
  const cap = parseAmount($('#bCap').value, MAIN) || null;
  const cats = {};
  budForm.querySelectorAll('[data-cat]').forEach(i => { cats[i.dataset.cat] = parseAmount(i.value, MAIN) || null; });
  const sum = Object.values(cats).reduce((a, v) => a + (v || 0), 0);
  if (cap && sum > cap) { invalid($('#bCap'), '#eBCap', `Category limits add up to ${money(sum)}, more than this limit.`).focus(); return; }
  budgets = { cur: MAIN, cap, cats };
  persistBud();
  render();
  closeDialog(budSheet);
});
twoTap(budClear, () => {
  budgets = { cur: MAIN, cap: null, cats: {} };
  persistBud();
  render();
  closeDialog(budSheet);
});

twoTap($('#resetData'), () => {
  try { [KEY, ACC_KEY, BIRTH_KEY, BUD_KEY].forEach(k => localStorage.removeItem(k)); } catch (e) { /* ignore */ }
  entries = sampleData(); accounts = sampleAccounts(); budgets = suggestedBudgets(); birth = '';
  render();
  say('Sample data restored.');
});

render();
showGate();
