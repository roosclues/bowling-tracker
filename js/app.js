// Hash router, bottom tabs, theme, glossary pop-ups, messages, and service worker registration.

import { db, save, currentGame, onExternalChange, loadProblem } from './storage.js';
import { APP_VERSION } from './version.js';
import { GLOSSARY } from './terms.js';
import { go, toast, dismissToast, holdToast, esc } from './util.js';
import { icon } from './ui.js';
import { keepAwake } from './device.js';
import { maybeAutoBackup } from './autobackup.js';
import * as home from './views/home.js';
import * as session from './views/session.js';
import * as game from './views/game.js';
import * as summary from './views/summary.js';
import * as score from './views/score.js';
import * as stats from './views/stats.js';
import * as settings from './views/settings.js';
import * as help from './views/help.js';
import * as changelog from './views/changelog.js';
import * as practice from './views/practice.js';
import * as goals from './views/goals.js';
import * as lanes from './views/lanes.js';
import * as coach from './views/coach.js';
import * as balls from './views/balls.js';

const root = document.getElementById('view');

// Theme (Settings → Theme) lives on <html> so the CSS can switch colors, fonts and layout.
// The phone's status bar takes the top bar's color.
const themeMeta = document.querySelector('meta[name="theme-color"]');
function applySkin() {
  document.documentElement.dataset.skin = db.settings.skin;
  themeMeta.content = getComputedStyle(document.documentElement).getPropertyValue('--bar').trim() || '#0b1222';
}
matchMedia('(prefers-color-scheme: dark)').addEventListener('change', applySkin);

const TABS = [
  ['home', '#/', 'home', 'Home'],
  ['bowl', '#/bowl', 'ball', 'Bowl'],
  ['coach', '#/coach', 'coach', 'Coach'],
  ['stats', '#/stats', 'stats', 'Stats'],
  ['help', '#/help', 'help', 'Help'],
  ['settings', '#/settings', 'settings', 'Settings'],
];
document.getElementById('tabbar').innerHTML = TABS.map(([tab, href, ico, label]) =>
  `<a href="${href}" data-tab="${tab}"><span class="ti">${icon(ico, 24)}</span>${label}</a>`).join('');

const routes = [
  [/^#\/?$/, home.render, 'home'],
  [/^#\/new$/, (r) => session.renderForm(r), 'bowl'],
  [/^#\/session\/(\w+)$/, session.renderDetail, 'home'],
  [/^#\/session\/(\w+)\/edit$/, session.renderForm, 'home'],
  [/^#\/game\/(\w+)\/(\w+)$/, game.render, 'bowl'],
  [/^#\/edit\/(\w+)\/(\w+)\/(\d)\/(\d)$/, game.renderEdit, 'bowl'],
  [/^#\/review\/(\w+)\/(\w+)$/, game.renderReview, 'bowl'],
  [/^#\/summary\/(\w+)\/(\w+)$/, summary.render, 'bowl'],
  [/^#\/move\/(\w+)\/(\w+)$/, session.renderMove, 'bowl'],
  [/^#\/score(?:\/(\w+))?(?:\/(\w+))?$/, score.render, 'bowl'],
  [/^#\/stats$/, stats.render, 'stats'],
  [/^#\/settings$/, settings.render, 'settings'],
  [/^#\/help$/, help.render, 'help'],
  [/^#\/changelog$/, changelog.render, 'settings'],
  [/^#\/practice(?:\/([\d-]+))?$/, practice.render, 'bowl'],
  [/^#\/goals$/, goals.render, 'home'],
  [/^#\/lanes$/, lanes.render, 'home'],
  [/^#\/coach$/, coach.render, 'coach'],
  [/^#\/balls$/, balls.render, 'settings'],
  [/^#\/bowl$/, () => {
    const cur = currentGame();
    go(cur ? `#/game/${cur.session.id}/${cur.game.id}` : '#/new', { replace: true });
  }, 'bowl'],
];

let lastHash = null;
function route() {
  const hash = location.hash || '#/';
  root.onclick = null;
  const match = routes.find(([re]) => re.test(hash));
  const [re, fn, tab] = match ?? routes[0];
  document.querySelectorAll('.tabbar a').forEach((a) => {
    a.classList.toggle('on', a.dataset.tab === tab);
    if (a.dataset.tab === tab) a.setAttribute('aria-current', 'page');
    else a.removeAttribute('aria-current');
  });
  document.body.classList.toggle('has-actionbar', false);
  applySkin();
  try {
    fn(root, ...(hash.match(re)?.slice(1) ?? []));
  } catch (e) {
    console.error(e);
    root.innerHTML = `
      <div class="page"><div class="card">
        <h3>Something went wrong on this screen</h3>
        <p class="hint">Your saved games are not affected. Error: ${esc(e.message)}</p>
        <a class="btn primary block" href="#/">Go home</a>
        <a class="btn block" href="#/settings">Settings &amp; backup</a>
      </div></div>`;
  }
  document.body.classList.toggle('has-actionbar', !!root.querySelector('.actionbar'));
  // No tabs while entering balls: the pins and Save get the room. The top bar's back arrow stays.
  document.body.classList.toggle('in-game', /^#\/(game|edit|review)\//.test(hash));
  keepAwake(hash.startsWith('#/game/'));
  if (hash !== lastHash) window.scrollTo({ top: 0 });
  lastHash = hash;
}

// A brand-new install has nothing to announce; existing users see "What's new" on Home after updates.
if (!db.settings.seenVersion && db.sessions.length === 0) {
  db.settings.seenVersion = APP_VERSION;
  save();
}

window.addEventListener('hashchange', route);
onExternalChange(route);
route();

if (loadProblem) {
  alert(`Your saved data could not be read (${loadProblem.message}). A copy was kept on this phone. You can restore a backup from Settings.`);
}

// Today's automatic backup, when the app opens and when it comes back into view (a phone can
// keep the app open for days). It's taken before anything is changed, at most once a day.
maybeAutoBackup();
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible') maybeAutoBackup();
});

// Messages hide by themselves (util.js toast), except while touched or focused; × hides them now.
const toastEl = document.getElementById('toast');
toastEl.querySelector('.toast-x').addEventListener('click', dismissToast);
toastEl.addEventListener('pointerdown', () => holdToast(true));
['pointerup', 'pointercancel', 'pointerleave'].forEach((type) => toastEl.addEventListener(type, () => holdToast(toastEl.contains(document.activeElement))));
toastEl.addEventListener('focusin', () => holdToast(true));
toastEl.addEventListener('focusout', () => holdToast(false));

// Glossary pop-up for every (i) button.
const dialog = document.getElementById('infoDialog');
document.addEventListener('click', (e) => {
  const btn = e.target.closest('.info');
  if (!btn) return;
  e.preventDefault();
  const term = GLOSSARY[btn.dataset.term];
  if (!term) return;
  dialog.querySelector('h3').textContent = term.title;
  dialog.querySelector('p').textContent = term.text;
  dialog.showModal();
});
dialog.addEventListener('click', (e) => {
  if (e.target === dialog || e.target.closest('[data-close]')) dialog.close();
});

if ('serviceWorker' in navigator) {
  // A new version installs in the background; it takes over on the next launch.
  let hadController = !!navigator.serviceWorker.controller;
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    // This one stays until it's dismissed: it asks you to do something.
    if (hadController) toast('App updated. Close and reopen it to use the new version.', { sticky: true });
    hadController = true;
  });
  window.addEventListener('load', () => navigator.serviceWorker.register('sw.js').catch(() => {}));
}
