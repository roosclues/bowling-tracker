// Small shared helpers for views.

export function esc(value) {
  return String(value ?? '').replace(/[&<>"']/g, (c) => (
    { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]
  ));
}

export function uid() {
  return Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
}

// 'YYYY-MM-DD' for today (or for `d`), in the phone's own time zone.
export function todayISO(d = new Date()) {
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

// toLocaleDateString sets up a new formatter on every call, which is slow over hundreds of
// rows (a table of 500 games took a tenth of a second), so each format is set up once.
const formatters = new Map();
export function formatDate(date, opts) {
  const key = JSON.stringify(opts);
  if (!formatters.has(key)) formatters.set(key, new Intl.DateTimeFormat(undefined, opts));
  return formatters.get(key).format(date);
}

export function fmtDate(iso) {
  if (!iso) return '';
  const [y, m, d] = iso.split('-').map(Number);
  return formatDate(new Date(y, m - 1, d), { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' });
}

// 'Oct 29', plus the year when it isn't this year.
export function fmtShortDate(iso) {
  const [y, m, d] = iso.split('-').map(Number);
  return formatDate(new Date(y, m - 1, d), {
    month: 'short', day: 'numeric', ...(y === new Date().getFullYear() ? {} : { year: 'numeric' }),
  });
}

// 'November 2026' for a 'YYYY-MM' key; 'Nov' with style 'short' (plus the year when it isn't this year).
export function fmtMonth(key, style = 'long') {
  const [y, m] = key.split('-').map(Number);
  const opts = style === 'short'
    ? { month: 'short', ...(y === new Date().getFullYear() ? {} : { year: 'numeric' }) }
    : { month: 'long', year: 'numeric' };
  return formatDate(new Date(y, m - 1, 1), opts);
}

// { day: '28', month: 'Oct', weekday: 'Tue' } for date badges.
export function dateParts(iso) {
  const [y, m, d] = iso.split('-').map(Number);
  const date = new Date(y, m - 1, d);
  return {
    day: String(d),
    month: formatDate(date, { month: 'short' }),
    weekday: formatDate(date, { weekday: 'short' }),
  };
}

export function pct(num, den) {
  return den ? Math.round((num / den) * 100) : null;
}

export function fmtPct(num, den) {
  const p = pct(num, den);
  return p === null ? '–' : `${p}%`;
}

export function avg(values) {
  return values.length ? values.reduce((a, b) => a + b, 0) / values.length : null;
}

// Ball speed is stored in mph and shown in the unit picked in Settings (km/h by default).
export const SPEED_UNITS = { kph: 'km/h', mph: 'mph' };
const KPH_PER_MPH = 1.609344;

export function toSpeedUnit(mph, unit) {
  return unit === 'mph' ? mph : mph * KPH_PER_MPH;
}

export function fromSpeedUnit(value, unit) {
  return unit === 'mph' ? value : value / KPH_PER_MPH;
}

// 15.5 -> '24.9 km/h'
export function fmtSpeed(mph, unit) {
  return `${toSpeedUnit(mph, unit).toFixed(1)} ${SPEED_UNITS[unit]}`;
}

// "1 game", "3 games". Pass the plural for irregular words: plural(n, 'try', 'tries').
export function plural(n, word, many = `${word}s`) {
  return `${n} ${n === 1 ? word : many}`;
}

// Returns a check that is false for a second tap landing right after the first, so a
// double tap on Save, Made or Undo only counts once.
export function tapGuard(ms = 350) {
  let until = 0;
  return () => {
    const now = performance.now();
    if (now < until) return false;
    until = now + ms;
    return true;
  };
}

// Shows a message at the bottom of the screen. It hides by itself after long enough to read it
// (about 4 seconds for a few words, up to 9 for a long one), but not while a finger is on it or
// it has the keyboard focus. `sticky` messages (a new version of the app) stay until they're
// dismissed with the × button. A newer message replaces the one showing. `action` ({ label, run })
// adds a button such as Undo: tapping it closes the message and runs it. A message with one stays
// at least 6 seconds, to leave time to tap it.
let toastTimer = 0;
let toastLeft = 0;  // ms still to show, kept while the timer is paused
let toastHeld = false;
const readTime = (message) => Math.min(9000, Math.max(3500, 2500 + 60 * message.length));

function startToastTimer() {
  clearTimeout(toastTimer);
  toastTimer = 0;
  if (toastLeft > 0 && !toastHeld) toastTimer = setTimeout(dismissToast, toastLeft);
}

export function toast(message, { sticky = false, action = null } = {}) {
  const el = document.getElementById('toast');
  el.querySelector('.toast-msg').textContent = message;
  const act = el.querySelector('.toast-act');
  if (act) {
    act.hidden = !action;
    act.textContent = action?.label ?? '';
    act.onclick = action ? () => { dismissToast(); action.run(); } : null;
  }
  el.classList.add('show');
  toastLeft = sticky ? 0 : Math.max(readTime(message), action ? 6000 : 0);
  startToastTimer();
}

export function dismissToast() {
  clearTimeout(toastTimer);
  toastTimer = 0;
  toastLeft = 0;
  toastHeld = false;
  const el = document.getElementById('toast');
  // The × keeps the focus otherwise, which would hold the next message on screen.
  if (el.contains(document.activeElement)) document.activeElement.blur();
  el.classList.remove('show');
}

// While the message is touched or focused it stays; once it's let go it hides 2.5 seconds later.
export function holdToast(held) {
  if (held === toastHeld) return;
  toastHeld = held;
  if (held) {
    clearTimeout(toastTimer);
    toastTimer = 0;
  } else if (toastLeft > 0) {
    toastLeft = 2500;
    startToastTimer();
  }
}

// Navigate. Use { replace: true } for redirects so the phone's Back button skips them
// instead of bouncing straight back into the redirect.
export function go(hash, { replace = false } = {}) {
  if (location.hash === hash) window.dispatchEvent(new HashChangeEvent('hashchange'));
  else if (replace) location.replace(hash);
  else location.hash = hash;
}
