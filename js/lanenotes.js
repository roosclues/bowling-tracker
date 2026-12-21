// Lanes and lane notes.
//
// A session's lane can be one lane ("12") or a pair ("13-14": league play moves between the two
// lanes that share a ball return, every frame). parseLanes reads whatever was typed ("13 and 14",
// "13/14", "14-13") and fmtLanes writes it one way, so they all mean the same lanes.
//
// Lane notes are your own notes about lanes at a bowling center (Avoid / Good, problem chips, a
// few words), one per center and lane (or pair). A note with no lane is about the whole alley.
// These helpers take the list (db.laneNotes) so they stay free of storage; the screens save
// after changing it.

import { esc, fmtShortDate, todayISO, uid } from './util.js';

// The lanes in `text`, as numbers in order without repeats: "13 and 14" → ['13', '14'],
// "07" → ['7']. Text without a number (a lane called "A") is kept as it is, in lower case.
export function parseLanes(text) {
  const t = String(text ?? '').trim();
  const nums = t.match(/\d+/g);
  if (!nums) return t ? [t.toLowerCase()] : [];
  return [...new Set(nums.map(Number))].filter((n) => n > 0).sort((a, b) => a - b).map(String);
}

// "13-14" for two lanes side by side, "13, 20" for others, "12" for one; '' for none.
export function fmtLanes(text) {
  const t = String(text ?? '').trim();
  if (!/\d/.test(t)) return t;
  const lanes = parseLanes(t);
  return lanes.length === 2 && Number(lanes[1]) === Number(lanes[0]) + 1 ? lanes.join('-') : lanes.join(', ');
}

// "Lane 12", "Lanes 13-14", or '' with no lane. Not escaped.
export function laneLabel(text) {
  const lanes = parseLanes(text);
  if (!lanes.length) return '';
  return `${lanes.length > 1 ? 'Lanes' : 'Lane'} ${fmtLanes(text)}`;
}

// The pair a lane belongs to, odd lane first: 13 → '13-14', 14 → '13-14'. Null for anything
// that isn't a single lane number.
export function pairFor(text) {
  const lanes = parseLanes(text);
  if (lanes.length !== 1 || !/^\d+$/.test(lanes[0])) return null;
  const n = Number(lanes[0]);
  const odd = n % 2 ? n : n - 1;
  return odd < 1 ? null : `${odd}-${odd + 1}`;
}

// The two lanes of a pair session, or null when the session is on one lane (or none).
export function pairLanes(text) {
  const lanes = parseLanes(text);
  return lanes.length === 2 ? lanes : null;
}

// The lane the next game in `session` starts on: the other one from the last game that said,
// or null when the session isn't on a pair or no game there has said.
export function startLaneAfter(session) {
  const pair = pairLanes(session.lane);
  const prev = pair && [...session.games].reverse().find((g) => pair.includes(g.startLane));
  return prev ? pair.find((l) => l !== prev.startLane) : null;
}

const centerKey = (center) => String(center ?? '').trim().toLowerCase();

export function laneKey(center, lane) {
  return `${centerKey(center)}|${parseLanes(lane).join('-')}`;
}

// The note kept for exactly this center and lane (or pair); with no lane, the alley note.
export function findNote(notes, center, lane) {
  const k = laneKey(center, lane);
  return notes.find((n) => laneKey(n.center, n.lane) === k) ?? null;
}

// Your note about the whole alley, or null.
export function alleyNote(notes, center) {
  return centerKey(center) ? findNote(notes, center, '') : null;
}

// Notes about any lane you're on: bowling 13-14 finds notes on 13, on 14 and on 13-14.
// The alley note isn't one of them.
export function notesFor(notes, center, lane) {
  const mine = parseLanes(lane);
  if (!mine.length) return [];
  const c = centerKey(center);
  return notes.filter((n) => centerKey(n.center) === c && parseLanes(n.lane).some((l) => mine.includes(l)));
}

// Lane notes at a center (not the alley note): Avoid lanes first, then Good, then the rest,
// each by lane number.
const ORDER = { avoid: 0, good: 1 };
export function notesAt(notes, center) {
  const c = centerKey(center);
  return notes.filter((n) => centerKey(n.center) === c && n.lane).sort((a, b) =>
    (ORDER[a.verdict] ?? 2) - (ORDER[b.verdict] ?? 2) || fmtLanes(a.lane).localeCompare(fmtLanes(b.lane), undefined, { numeric: true }));
}

// Every center with a note, A to Z.
export function notedCenters(notes) {
  const seen = new Map();
  for (const n of notes) if (n.center && !seen.has(centerKey(n.center))) seen.set(centerKey(n.center), n.center);
  return [...seen.values()].sort((a, b) => a.localeCompare(b));
}

// Adds a note, or replaces the one already kept for that center and lane. Returns it.
// An empty lane makes it the note about the whole alley.
export function saveNote(notes, { center, lane = '', verdict = null, tags = [], text = '' }) {
  const old = findNote(notes, center, lane);
  const note = { id: old?.id ?? uid(), center: center.trim(), lane: fmtLanes(lane), verdict, tags, text: text.trim(), date: todayISO() };
  if (old) notes.splice(notes.indexOf(old), 1, note);
  else notes.push(note);
  return note;
}

export function deleteNote(notes, id) {
  const i = notes.findIndex((n) => n.id === id);
  if (i >= 0) notes.splice(i, 1);
}

// "Avoid · Ball return, Oily · “jams a lot” · 12 Oct", escaped for HTML.
export function noteSummary(note) {
  return [
    note.verdict === 'avoid' && '<b class="lane-avoid">Avoid</b>',
    note.verdict === 'good' && '<b class="lane-good">Good</b>',
    note.tags.length && esc(note.tags.join(', ')),
    note.text && `“${esc(note.text)}”`,
    fmtShortDate(note.date),
  ].filter(Boolean).join(' · ');
}

// "Avoid this alley · Avoid lanes 7, 12 here · Good: 3", or '' with nothing marked. Escaped.
export function laneWarning(notes, center) {
  const alley = alleyNote(notes, center);
  const here = notesAt(notes, center);
  const avoid = here.filter((n) => n.verdict === 'avoid').map((n) => esc(n.lane));
  const good = here.filter((n) => n.verdict === 'good').map((n) => esc(n.lane));
  return [
    alley?.verdict === 'avoid' && 'Avoid this alley',
    alley?.verdict === 'good' && 'A good alley',
    avoid.length && `Avoid ${avoid.length === 1 && !avoid[0].match(/\D/) ? 'lane' : 'lanes'} ${avoid.join(', ')} here`,
    good.length && `Good: ${good.join(', ')}`,
  ].filter(Boolean).join(' · ');
}

// Whether `center` has something marked Avoid: the alley or one of its lanes.
export function hasAvoid(notes, center) {
  return alleyNote(notes, center)?.verdict === 'avoid' || notesAt(notes, center).some((n) => n.verdict === 'avoid');
}
