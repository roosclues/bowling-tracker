// Lane notes: what you noticed about a bowling alley and each of its lanes (Avoid / Good,
// problems, a few words), so next time you can ask the desk for another lane, or go elsewhere.
// Home, the session and the summary open it with showLanes(), passing the center, the lane
// you're on and where Back goes. "All your alleys" lists every alley with what to avoid there.

import { db, save, findSession } from '../storage.js';
import {
  notesAt, findNote, notesFor, alleyNote, saveNote, deleteNote, noteSummary, laneKey, laneWarning, hasAvoid,
  fmtLanes, laneLabel, pairFor,
} from '../lanenotes.js';
import { LANE_TAGS, infoButton } from '../terms.js';
import { topbar } from '../ui.js';
import { esc, go, toast } from '../util.js';

let view = { center: '', lane: '', alley: false, sid: '', back: '#/' };
let form = null; // the note being written: { alley, lane, verdict, tags, text }

export function showLanes({ center = '', lane = '', alley = false, sid = '', back = '#/' } = {}) {
  view = { center, lane, alley, sid, back };
  form = null;
  go('#/lanes');
}

// A lane box with a "Pair: 13-14" chip beside it: once one lane number is typed, one tap fills
// in its pair, so a keyboard without "-" can still enter one. Put laneBoxHTML() in the form,
// then call mountLanePair() on it. `onChange` runs after the chip changes the box.
export function laneBoxHTML({ id, name = '', value = '', placeholder = 'e.g. 12 or 13-14' }) {
  return `
    <div class="lane-box">
      <input id="${id}"${name ? ` name="${name}"` : ''} inputmode="numeric" maxlength="20" placeholder="${placeholder}" value="${esc(value)}" autocomplete="off">
      <button type="button" class="chip pair-chip" id="${id}Pair" hidden></button>
    </div>`;
}

export function mountLanePair(input, onChange = () => {}) {
  const chip = document.getElementById(`${input.id}Pair`);
  const sync = () => {
    const pair = pairFor(input.value);
    chip.hidden = !pair;
    if (pair) {
      chip.textContent = `Pair: ${pair}`;
      chip.setAttribute('aria-label', `Bowling a pair: lanes ${pair}`);
    }
  };
  input.addEventListener('input', sync);
  // "13 and 14" or "14/13" becomes "13-14" once you leave the box.
  input.addEventListener('change', () => {
    const tidy = fmtLanes(input.value);
    if (tidy !== input.value.trim()) {
      input.value = tidy;
      sync();
      onChange();
    }
  });
  chip.addEventListener('click', () => {
    input.value = pairFor(input.value) ?? input.value;
    sync();
    onChange();
  });
  sync();
}

// The notes about the lanes a session is on, one line each with Edit, or a way to add one.
// For the session and summary screens; the button's data-lane says which note to open.
export function laneNoteRow(session) {
  const notes = notesFor(db.laneNotes, session.center, session.lane);
  const rows = notes.length
    ? notes.map((n) => `
      <p class="lane-row"><span>${esc(laneLabel(n.lane))} · ${noteSummary(n)}</span><button type="button" class="link" data-act="lanenote" data-lane="${esc(n.lane)}" aria-label="Edit your note on ${esc(laneLabel(n.lane).toLowerCase())}">Edit</button></p>`).join('')
    : `<p class="lane-row"><button type="button" class="link" data-act="lanenote">${session.lane ? `Add a note about ${esc(laneLabel(session.lane).toLowerCase())}` : 'Add a lane note'}</button></p>`;
  return `<div id="laneRow">${rows}</div>`;
}

// Centers you've bowled at or noted lanes at, most recent first.
function centers() {
  const seen = new Map();
  const add = (c) => { if (c && !seen.has(c.trim().toLowerCase())) seen.set(c.trim().toLowerCase(), c); };
  for (let i = db.sessions.length - 1; i >= 0; i--) add(db.sessions[i].center);
  for (const n of db.laneNotes) add(n.center);
  return [...seen.values()];
}

const formFrom = (note, { lane = '', alley = false } = {}) => (note
  ? { alley: !note.lane, lane: note.lane, verdict: note.verdict, tags: [...note.tags], text: note.text }
  : { alley, lane: alley ? '' : lane, verdict: null, tags: [], text: '' });

const chip = (on, attrs, label) =>
  `<button type="button" class="chip${on ? ' on' : ''}" ${attrs} aria-pressed="${on}">${label}</button>`;

// Every alley with what you marked there, so you can see where to go and which lanes to ask
// for before you leave home. Tap one to open its notes.
function alleysCard(all, center) {
  if (all.length < 2) return '';
  return `
    <details class="card more" id="allAlleys">
      <summary>All your alleys <small>${all.length}</small></summary>
      <ul class="lane-notes alleys">${all.map((c) => {
        const warn = laneWarning(db.laneNotes, c);
        return `
        <li>
          <button type="button" class="alley-pick${c === center ? ' on' : ''}" data-center="${esc(c)}"${c === center ? ' aria-current="true"' : ''}>
            <span class="ln-lane">${esc(c)}</span>
            <span class="ln-sum${hasAvoid(db.laneNotes, c) ? ' warn' : ''}">${warn || 'No notes yet'}</span>
          </button>
        </li>`;
      }).join('')}</ul>
    </details>`;
}

export function render(root) {
  const all = centers();
  const center = view.center || db.settings.last?.center || all[0] || '';
  view.center = center;
  form ??= formFrom(view.alley ? alleyNote(db.laneNotes, center) : view.lane ? findNote(db.laneNotes, center, view.lane) : null,
    { lane: view.lane, alley: view.alley });
  const notes = notesAt(db.laneNotes, center);
  const alley = alleyNote(db.laneNotes, center);
  const existing = form.alley ? alley : form.lane.trim() ? findNote(db.laneNotes, center, form.lane) : null;
  const title = existing ? (existing.lane ? esc(laneLabel(existing.lane)) : 'This alley') : form.alley ? 'A note about this alley' : 'Add a lane note';

  root.innerHTML = `
    ${topbar({ back: view.back, title: 'Lane notes', sub: esc(center) })}
    <div class="page">
      <p class="hint">Mark lanes, or the whole alley, to avoid or that were good, so next time you can ask the desk for another lane. ${infoButton('laneNotes')}</p>
      ${alleysCard(all, center)}

      ${center ? `
      <p class="lane-row" id="alleyRow">${alley
        ? `<span><b>This alley</b> · ${noteSummary(alley)}</span><button type="button" class="link" data-act="alley" aria-label="Edit your note on this alley">Edit</button>`
        : '<button type="button" class="link" data-act="alley">Add a note about this alley</button>'}</p>` : ''}

      ${notes.length ? `
      <section class="card" id="laneList">
        <div class="card-h"><h3>Your lanes here</h3><small>${notes.length} noted</small></div>
        <ul class="lane-notes">${notes.map((n) => `
          <li>
            <span class="ln-lane">${esc(laneLabel(n.lane))}</span>
            <span class="ln-sum">${noteSummary(n)}</span>
            <button type="button" class="link" data-edit="${n.id}" aria-label="Edit ${esc(laneLabel(n.lane).toLowerCase())}">Edit</button>
          </li>`).join('')}</ul>
      </section>` : ''}

      <section class="card" id="laneForm">
        <div class="card-h"><h3>${title}</h3></div>
        ${center ? `
        <div class="seg full" id="noteKind" role="group" aria-label="What the note is about">
          ${chip(!form.alley, 'data-kind="lane"', 'A lane')}
          ${chip(form.alley, 'data-kind="alley"', 'Whole alley')}
        </div>` : `
        <div class="field">
          <label for="noteCenter">Bowling center</label>
          <input id="noteCenter" placeholder="e.g. Strike Zone Lanes">
        </div>`}
        <div class="field"${form.alley ? ' hidden' : ''}>
          <label for="noteLane">Lane number ${infoButton('lanePair')}</label>
          ${laneBoxHTML({ id: 'noteLane', value: form.lane })}
        </div>
        <div class="field">
          <label>How was it?</label>
          <div class="seg full" id="noteVerdict">
            ${chip(form.verdict === 'avoid', 'data-verdict="avoid"', 'Avoid')}
            ${chip(form.verdict === 'good', 'data-verdict="good"', 'Good')}
          </div>
        </div>
        <div class="field">
          <label>Problems</label>
          <div class="seg wrap" id="noteTags">${LANE_TAGS.map((t) => chip(form.tags.includes(t), `data-lane-tag="${esc(t)}"`, esc(t))).join('')}</div>
        </div>
        <div class="field">
          <label for="noteText">Note</label>
          <input id="noteText" type="text" maxlength="200" placeholder="${form.alley ? 'e.g. Oily on weekends' : 'e.g. Ball return jams'}" value="${esc(form.text)}">
        </div>
        <button type="button" class="btn primary block" data-act="save">Save ${form.alley ? 'alley' : 'lane'} note</button>
        ${existing ? '<button type="button" class="btn danger block" data-act="delete">Delete this note</button>' : ''}
      </section>
    </div>`;

  const laneInput = root.querySelector('#noteLane');
  // Typing a lane that already has a note opens that note, unless you've started this one.
  const openTyped = () => {
    const note = findNote(db.laneNotes, center, form.lane);
    if (note && note !== existing && !form.verdict && !form.tags.length && !form.text.trim()) {
      form = formFrom(note);
      render(root);
    }
  };
  laneInput.addEventListener('input', () => { form.lane = laneInput.value; });
  laneInput.addEventListener('change', openTyped);
  mountLanePair(laneInput, () => {
    form.lane = laneInput.value;
    openTyped();
  });
  root.querySelector('#noteText').addEventListener('input', (e) => { form.text = e.target.value; });

  root.onclick = (e) => {
    const el = e.target.closest('button');
    if (!el) return;
    if (el.dataset.center) {
      view = { ...view, center: el.dataset.center, lane: '', alley: false };
      form = null;
      render(root);
      window.scrollTo({ top: 0 });
      return;
    }
    if (el.dataset.kind) {
      const alleyNow = el.dataset.kind === 'alley';
      if (alleyNow === form.alley) return;
      // Switching starts the other kind of note: the alley's own note if it has one.
      form = alleyNow ? formFrom(alley, { alley: true }) : formFrom(null);
      render(root);
      return;
    }
    if (el.dataset.verdict) {
      form.verdict = form.verdict === el.dataset.verdict ? null : el.dataset.verdict;
      root.querySelectorAll('[data-verdict]').forEach((b) => {
        b.classList.toggle('on', b.dataset.verdict === form.verdict);
        b.setAttribute('aria-pressed', String(b.dataset.verdict === form.verdict));
      });
      return;
    }
    if (el.dataset.laneTag) {
      const t = el.dataset.laneTag;
      form.tags = form.tags.includes(t) ? form.tags.filter((x) => x !== t) : [...form.tags, t];
      el.classList.toggle('on');
      el.setAttribute('aria-pressed', String(form.tags.includes(t)));
      return;
    }
    if (el.dataset.edit || el.dataset.act === 'alley') {
      form = el.dataset.edit ? formFrom(db.laneNotes.find((n) => n.id === el.dataset.edit)) : formFrom(alley, { alley: true });
      render(root);
      root.querySelector('#laneForm').scrollIntoView({ block: 'start' });
      return;
    }
    if (el.dataset.act === 'save') {
      const at = center || root.querySelector('#noteCenter')?.value.trim() || '';
      const lane = form.alley ? '' : fmtLanes(form.lane);
      if (!at || (!lane && !form.alley)) {
        toast(at ? 'Type the lane number first' : 'Type the bowling center first');
        return;
      }
      if (!form.verdict && !form.tags.length && !form.text.trim()) {
        toast('Pick Avoid or Good, a problem, or write a note first');
        return;
      }
      saveNote(db.laneNotes, { center: at, lane, verdict: form.verdict, tags: form.tags, text: form.text });
      // A session started without a lane (one-tap "Bowl at …") now knows where you bowled.
      const s = view.sid && findSession(view.sid);
      if (s && lane && !s.lane && laneKey(s.center, '') === laneKey(at, '')) s.lane = lane;
      save();
      toast(lane ? `Saved ${laneLabel(lane).toLowerCase()}` : `Saved your note on ${at}`);
      view = { ...view, center: at, lane, alley: false };
      form = null;
      if (!lane) form = formFrom(null);
      render(root);
      return;
    }
    if (el.dataset.act === 'delete' && existing) {
      const what = existing.lane ? laneLabel(existing.lane).toLowerCase() : 'this alley';
      if (!confirm(`Delete your note about ${what}?`)) return;
      deleteNote(db.laneNotes, existing.id);
      save();
      toast(`Deleted the note about ${what}`);
      view = { ...view, lane: '', alley: false };
      form = null;
      render(root);
    }
  };
}
