// My balls: the balls you own (name, weight, strike or spare ball, cover), so a session and each
// ball can pick one with a tap, and when each one is due for care. Opened from Settings and
// from the coach's ball care reminder.

import { db, save } from '../storage.js';
import {
  COVERS, ROLES, MAX_BALLS, activeBalls, ballDetails, gamesWith, careStatus, renameInSessions, ballUsed, ballByName,
} from '../balls.js';
import { infoButton } from '../terms.js';
import { topbar, icon } from '../ui.js';
import { esc, go, toast, plural, uid } from '../util.js';

let back = '#/settings';
let form = null; // the ball being written: { id, name, weight, role, cover, coverPicked }

export function showBalls({ from = '#/settings' } = {}) {
  back = from;
  form = null;
  go('#/balls');
}

const blank = () => ({ id: null, name: '', weight: '', role: 'strike', cover: 'reactive', coverPicked: false });
const formFrom = (b) => ({ id: b.id, name: b.name, weight: b.weight ?? '', role: b.role, cover: b.cover, coverPicked: true });

const chip = (on, attrs, label) =>
  `<button type="button" class="chip${on ? ' on' : ''}" ${attrs} aria-pressed="${on}">${label}</button>`;

// "Surface refresh due" (or "Oil extraction due") for the list, '' when nothing is.
function dueText(ball, games) {
  const due = careStatus(ball, games).filter((c) => c.due);
  return due.length ? `${due.map((c) => c.label).join(' and ')} due` : '';
}

function listCard() {
  if (!db.balls.length) return '';
  // Balls you still use first, retired ones after.
  const list = [...activeBalls(db.balls), ...db.balls.filter((b) => b.retired)];
  return `
    <section class="card" id="ballList">
      <div class="card-h"><h3>Your balls</h3><small>${plural(activeBalls(db.balls).length, 'in use', 'in use')}</small></div>
      <ul class="ball-list">${list.map((b) => {
        const games = gamesWith(db.sessions, b);
        const due = b.retired ? '' : dueText(b, games);
        return `
        <li>
          <span class="ball-info">
            <strong>${esc(b.name)}</strong>
            <span class="sub">${[ROLES.find((r) => r.key === b.role).label, esc(ballDetails(b)), plural(games, 'game'), b.retired && 'retired'].filter(Boolean).join(' · ')}</span>
            ${due ? `<span class="sub ball-due">${due}</span>` : ''}
          </span>
          <button type="button" class="link" data-edit="${b.id}" aria-label="Edit ${esc(b.name)}">Edit</button>
        </li>`;
      }).join('')}</ul>
    </section>`;
}

// For a ball you're editing: how many games since each kind of care, and a button for when
// it's done.
function careHTML(ball) {
  const games = gamesWith(db.sessions, ball);
  const list = careStatus(ball, games);
  if (!list.length) return `<p class="hint">${ball.cover === 'plastic' ? 'A plastic ball needs no more than a wipe after each session.' : ''}</p>`;
  return `
    <div class="field" id="ballCare">
      <label>Ball care ${infoButton('ballCare')}</label>
      <ul class="kv side">${list.map((c) => `
        <li class="kv-row">
          <span class="kv-label">${c.label}<small class="kv-sub">about every ${c.every} games</small></span>
          <span class="kv-val${c.due ? ' care-due' : ''}">${c.since}</span>
          <span class="kv-side">games since</span>
        </li>`).join('')}</ul>
      <div class="care-btns">${list.map((c) => `<button type="button" class="btn" data-care="${c.key}">${icon('check', 18)} ${c.done}</button>`).join('')}</div>
    </div>`;
}

export function render(root) {
  form ??= blank();
  const ball = form.id ? db.balls.find((b) => b.id === form.id) : null;
  if (form.id && !ball) form = blank();
  const used = ball && ballUsed(db.sessions, ball);

  root.innerHTML = `
    ${topbar({ back, title: 'My balls' })}
    <div class="page">
      <p class="hint">The balls you own. Pick one when you start a session, and on each ball with What to log: Everything. Stats then compares them, and the coach says when one needs care.</p>
      ${listCard()}

      <section class="card" id="ballForm">
        <div class="card-h"><h3>${ball ? esc(ball.name) : 'Add a ball'}</h3></div>
        <div class="field">
          <label for="ballName">Name</label>
          <input id="ballName" maxlength="40" placeholder="e.g. Storm Phaze II" value="${esc(form.name)}" autocomplete="off">
        </div>
        <div class="field">
          <label for="ballWeight">Weight (lb)</label>
          <input id="ballWeight" type="number" inputmode="numeric" min="6" max="16" placeholder="e.g. 15 (optional)" value="${esc(form.weight)}">
        </div>
        <div class="field">
          <label>Used for</label>
          <div class="seg full" id="ballRole">${ROLES.map((r) => chip(form.role === r.key, `data-role="${r.key}"`, r.label)).join('')}</div>
        </div>
        <div class="field">
          <label>Cover ${infoButton('cover')}</label>
          <div class="seg full" id="ballCover">${COVERS.map((c) => chip(form.cover === c.key, `data-cover="${c.key}"`, c.label)).join('')}</div>
        </div>
        ${ball && !ball.retired ? careHTML(ball) : ''}
        <button type="button" class="btn primary block" data-act="save">${ball ? 'Save changes' : `${icon('plus', 20)} Add ball`}</button>
        ${ball ? `
          ${used
            ? `<button type="button" class="btn block" data-act="retire">${ball.retired ? 'Use this ball again' : 'Retire this ball'}</button>
               <p class="hint">${ball.retired ? 'Retired balls keep their games but aren\'t offered when you bowl.' : 'Retire a ball you no longer use: its games keep it, and it stops being offered when you bowl.'}</p>`
            : '<button type="button" class="btn danger block" data-act="delete">Delete this ball</button>'}
          <button type="button" class="link" data-act="new">Add another ball instead</button>` : ''}
      </section>
    </div>`;

  root.querySelector('#ballName').addEventListener('input', (e) => { form.name = e.target.value; });
  root.querySelector('#ballWeight').addEventListener('input', (e) => { form.weight = e.target.value; });

  const pick = (sel, key) => root.querySelectorAll(sel).forEach((b) => {
    const on = b.dataset[key] === form[key];
    b.classList.toggle('on', on);
    b.setAttribute('aria-pressed', String(on));
  });

  root.onclick = (e) => {
    const el = e.target.closest('button');
    if (!el) return;
    if (el.dataset.role) {
      form.role = el.dataset.role;
      // A spare ball is usually plastic, a strike ball reactive, until you pick the cover.
      if (!form.coverPicked) form.cover = form.role === 'spare' ? 'plastic' : 'reactive';
      pick('[data-role]', 'role');
      pick('[data-cover]', 'cover');
      return;
    }
    if (el.dataset.cover) {
      form.cover = el.dataset.cover;
      form.coverPicked = true;
      pick('[data-cover]', 'cover');
      return;
    }
    if (el.dataset.edit) {
      form = formFrom(db.balls.find((b) => b.id === el.dataset.edit));
      render(root);
      root.querySelector('#ballForm').scrollIntoView({ block: 'start' });
      return;
    }
    if (el.dataset.care && ball) {
      const c = careStatus(ball, gamesWith(db.sessions, ball)).find((x) => x.key === el.dataset.care);
      ball.care[c.key] = gamesWith(db.sessions, ball);
      save();
      toast(`${c.done.replace(' today', '')}: counting games from now`);
      render(root);
      return;
    }
    switch (el.dataset.act) {
      case 'new':
        form = blank();
        render(root);
        break;
      case 'save': {
        const name = form.name.trim();
        if (!name) {
          toast('Type the ball\'s name first');
          return;
        }
        const same = ballByName(db.balls, name);
        if (same && same !== ball) {
          toast(`You already have a ball called ${same.name}`);
          return;
        }
        const w = Number(form.weight);
        const weight = String(form.weight).trim() && Number.isInteger(w) && w >= 6 && w <= 16 ? w : null;
        if (String(form.weight).trim() && weight == null) {
          toast('Ball weights are 6 to 16 lb');
          return;
        }
        if (ball) {
          renameInSessions(db, ball.name, name);
          Object.assign(ball, { name, weight, role: form.role, cover: form.cover });
        } else {
          if (db.balls.length >= MAX_BALLS) {
            toast(`You can keep up to ${MAX_BALLS} balls. Delete or retire one first.`);
            return;
          }
          db.balls.push({ id: uid(), name, weight, role: form.role, cover: form.cover, retired: false, care: { surface: null, oil: null } });
        }
        save();
        toast(ball ? `Saved ${name}` : `Added ${name}`);
        form = blank();
        render(root);
        break;
      }
      case 'retire':
        ball.retired = !ball.retired;
        save();
        toast(ball.retired ? `${ball.name} retired` : `${ball.name} is back in your bag`);
        form = blank();
        render(root);
        break;
      case 'delete':
        if (!confirm(`Delete ${ball.name}?`)) return;
        db.balls.splice(db.balls.indexOf(ball), 1);
        save();
        toast(`Deleted ${ball.name}`);
        form = blank();
        render(root);
        break;
    }
  };
}
