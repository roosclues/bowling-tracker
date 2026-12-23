// All data lives in one JSON document in localStorage.
//
// db = {
//   version: 1,
//   settings: { hand: 'R'|'L', last: {center, ball, spareBallName, oil, oilLength, league}, sessionsSinceBackup, lastBackup, keepAwake, haptics,
//               skin: 'classic'|'minimal', seenVersion, log: 'pins'|'line'|'all', speedUnit: 'kph'|'mph',
//               goals: [{ key, target, reachedOn, reachedGame }],
//               league: { on, base, pct, seasonStart, average } },
//   sessions: [{ id, date, center, lane, ball, spareBallName, oil, oilLength, notes, league,
//                games: [{ id, frames: [[shot, ...] x10], done, score, typed, startLane }] }],
//     (lane: one lane "12" or a pair "13-14"; ball / spareBallName: names of your balls)
//     (typed: the final score typed in for a game whose balls weren't all logged; left out otherwise)
//     (startLane: on a pair, the lane frame 1 was bowled on; left out otherwise)
//   practice: [{ id, date, leave: [pins], made, miss: 'left'|'right'|null, feet, target }]   (spare practice tries)
//   laneNotes: [{ id, center, lane, verdict: 'avoid'|'good'|null, tags: [], text, date }]   (one per center + lane;
//     lane '' is the note about the whole alley)
//   balls: [{ id, name, weight, role, cover, retired, care: { surface, oil } }]   (your balls: see balls.js)
// }
// shot = { standing: [pins], feet, target, breakpoint, hit, speed (mph), tags: [], note }
//   (plus spareBall: true/false when "which ball" was logged, and ball: the id of one of your balls)
//   (plus unknown: true on a ball entered by its count: `standing` then holds stand-in pins)

import { scoreGame, knocked } from './scoring.js';
import { normalizeDB, compactJSON } from './normalize.js';
import { dataChanged, laneOfFrame } from './stats.js';
import { goalsCrossed } from './goals.js';
import { startLaneAfter } from './lanenotes.js';
import { ballById, ballLabel, sessionHouseBall } from './balls.js';
import { todayISO, uid } from './util.js';

const KEY = 'bowltrack.v1';
const PREV_KEY = `${KEY}.before-restore`;

function emptyDB() {
  return normalizeDB({ sessions: [] });
}

// Set when saved data existed but couldn't be read; the raw text is kept under another key.
export let loadProblem = null;

function load() {
  let raw = null;
  try {
    raw = localStorage.getItem(KEY);
  } catch {
    return emptyDB();
  }
  if (!raw) return emptyDB();
  try {
    return normalizeDB(JSON.parse(raw));
  } catch (e) {
    const keptAs = `${KEY}.unreadable-${Date.now()}`;
    try { localStorage.setItem(keptAs, raw); } catch { /* storage full */ }
    loadProblem = { message: e.message, keptAs };
    return emptyDB();
  }
}

export const db = load();
dataChanged();

export function save() {
  dataChanged(); // the stats worked out so far are out of date
  try {
    localStorage.setItem(KEY, compactJSON(db));
    return true;
  } catch (e) {
    alert('Could not save your data: ' + e.message + '\nPlease make a backup from Settings.');
    return false;
  }
}

// Another copy of the app (e.g. the installed app and a browser tab) saved: pick up its data
// so this copy doesn't overwrite it on its next save.
const changeListeners = [];
export function onExternalChange(fn) {
  changeListeners.push(fn);
}
window.addEventListener('storage', (e) => {
  if (e.key !== KEY || e.newValue == null) return;
  try {
    Object.assign(db, normalizeDB(JSON.parse(e.newValue)));
    dataChanged();
    changeListeners.forEach((fn) => fn());
  } catch { /* ignore unreadable writes */ }
});

export async function requestPersist() {
  try {
    if (navigator.storage?.persist) return await navigator.storage.persist();
  } catch { /* not supported */ }
  return false;
}

export function findSession(id) {
  return db.sessions.find((s) => s.id === id);
}

export function findGame(sid, gid) {
  return findSession(sid)?.games.find((g) => g.id === gid);
}

// Sessions stay in date order; stats such as "new high game" and goals read them in this order.
// The sort is stable, so sessions on the same day keep the order they were bowled in.
export function sortSessions() {
  db.sessions.sort((a, b) => a.date.localeCompare(b.date));
}

// Moves a finished game to `date`: into the session `targetId` (one on that date), or into a
// new session with the same center, lane, ball and oil. A session's only game takes the session
// with it, so its notes stay. A session left with no games is removed. Returns the game's
// session, or null when the game is no longer in `session` (a second tap, or another open copy
// of the app moved it first): nothing changes then.
export function moveGame(session, game, date, targetId = null) {
  if (!session.games.includes(game)) return null;
  const target = targetId ? findSession(targetId) : null;
  let into;
  if (target && target !== session) {
    session.games.splice(session.games.indexOf(game), 1);
    // Ahead of a game still in progress, so that one stays the session's last game.
    const open = target.games.findIndex((g) => !g.done);
    target.games.splice(open < 0 ? target.games.length : open, 0, game);
    if (!session.games.length) {
      // Its notes go along rather than being lost with it.
      target.notes = [target.notes, session.notes].filter(Boolean).join('\n');
      db.sessions.splice(db.sessions.indexOf(session), 1);
    }
    into = target;
  } else if (session.games.length === 1) {
    session.date = date;
    into = session;
  } else {
    session.games.splice(session.games.indexOf(game), 1);
    into = {
      id: uid(), date, center: session.center, lane: session.lane, ball: session.ball, spareBallName: session.spareBallName,
      oil: session.oil, oilLength: session.oilLength, notes: '', league: !!session.league, games: [game],
    };
    db.sessions.push(into);
  }
  for (const goal of db.settings.goals) {
    if (goal.reachedGame === game.id) goal.reachedOn = into.date;
  }
  sortSessions();
  save();
  return into;
}

// The most recent unfinished game, if any.
export function currentGame() {
  for (let i = db.sessions.length - 1; i >= 0; i--) {
    const s = db.sessions[i];
    const g = s.games.find((x) => !x.done);
    if (g) return { session: s, game: g };
  }
  return null;
}

// A new game. In `session`, on a pair of lanes, it starts on the other lane from the game before
// (the usual league rule); the game screen shows that lane and one tap changes it.
export function newGame(session = null) {
  const game = { id: uid(), frames: Array.from({ length: 10 }, () => []), done: false, score: 0 };
  const start = session && startLaneAfter(session);
  if (start) game.startLane = start;
  return game;
}

export function refreshScore(game) {
  game.score = game.typed ?? scoreGame(game.frames).total;
}

// Adds a session with `games`, in date order, and counts it toward the backup reminder.
// The caller saves.
export function addSession(fields, games) {
  const session = { id: uid(), ...fields, games };
  db.sessions.push(session);
  sortSessions();
  db.settings.sessionsSinceBackup = (db.settings.sessionsSinceBackup || 0) + 1;
  return session;
}

// The latest session on `date` at `center`, or null: where a score added from Home goes.
export function sessionOn(date, center) {
  return db.sessions.filter((s) => s.date === date && s.center === center).pop() ?? null;
}

// Marks the goals that finishing `game` took from not met to met, so its summary can say so.
// reachedOn keeps the date the goal was first reached. The caller saves.
export function stampReachedGoals(session, game) {
  for (const goal of goalsCrossed(db.sessions, db.settings.goals, game)) {
    goal.reachedGame = game.id;
    goal.reachedOn ??= session.date;
  }
}

// Takes back what stampReachedGoals credited to `game`, when it is reopened or deleted.
// The caller saves.
export function unstampGoals(game) {
  for (const goal of db.settings.goals) {
    if (goal.reachedGame !== game.id) continue;
    goal.reachedGame = null;
    goal.reachedOn = null;
  }
}

// Finishes `game` with its final score typed in, for a game whose balls weren't all logged, or
// changes that score. The balls already logged stay. Goals follow a new score; saving the
// same score again leaves the goals it reached alone. The caller saves.
export function setTypedScore(session, game, score) {
  if (game.done && game.typed === score) return;
  game.typed = score;
  game.done = true;
  refreshScore(game);
  unstampGoals(game);
  stampReachedGoals(session, game);
}

// Back to logging ball by ball: the typed score goes and the game is in progress again.
// The caller saves.
export function clearTypedScore(game) {
  delete game.typed;
  game.done = false;
  unstampGoals(game);
  refreshScore(game);
}

// ---------- Backup / restore / export ----------

const BACKUP_EVERY_SESSIONS = 5;
const BACKUP_EVERY_DAYS = 14;

// Null when the backup is recent enough; otherwise { sessions, days, never } for the reminder.
export function backupDue() {
  const sessions = db.settings.sessionsSinceBackup || 0;
  if (!sessions) return null;
  const since = db.settings.lastBackup ?? db.sessions[0]?.date;
  const days = since ? Math.max(0, Math.floor((Date.parse(todayISO()) - Date.parse(since)) / 864e5)) : 0;
  if (sessions < BACKUP_EVERY_SESSIONS && days < BACKUP_EVERY_DAYS) return null;
  return { sessions, days, never: !db.settings.lastBackup };
}

function download(blob, filename) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}

// Share sheet (Drive, Gmail, etc.) when asked and supported, otherwise a plain download.
// Returns false only when the person closed the share sheet without sending.
export async function deliver(blob, filename, share) {
  const file = new File([blob], filename, { type: blob.type });
  if (share && navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file], title: filename });
      return true;
    } catch (e) {
      if (e.name === 'AbortError') return false;
    }
  }
  download(blob, filename);
  return true;
}

// Android only shares some file types (not .json), so backups are shared as .txt.
export function canShareFiles(type = 'text/plain', name = 'x.txt') {
  try {
    return !!navigator.canShare?.({ files: [new File(['x'], name, { type })] });
  } catch {
    return false;
  }
}

export async function downloadBackup({ share = false } = {}) {
  const stamp = todayISO();
  // The file itself records this backup, so restoring it doesn't bring back an old reminder.
  const snapshot = { ...db, settings: { ...db.settings, sessionsSinceBackup: 0, lastBackup: stamp } };
  const text = compactJSON(snapshot, 1);
  const sent = share
    ? await deliver(new Blob([text], { type: 'text/plain' }), `bowling-backup-${stamp}.txt`, true)
    : await deliver(new Blob([text], { type: 'application/json' }), `bowling-backup-${stamp}.json`, false);
  if (!sent) return false;
  db.settings.sessionsSinceBackup = 0;
  db.settings.lastBackup = stamp;
  save();
  return true;
}

// Replaces all data with the backup. The data it replaces is kept so the restore can be undone.
// `keep`: settings that stay as they are now instead of coming from the backup (an automatic
// backup keeps the backup reminder and its own switch).
export function restoreBackup(text, { keep = [] } = {}) {
  let data;
  try {
    data = JSON.parse(text);
  } catch {
    throw new Error('This file is not a Tenpin Notebook backup.');
  }
  const clean = normalizeDB(data);
  for (const k of keep) clean.settings[k] = db.settings[k];
  try { localStorage.setItem(PREV_KEY, compactJSON(db)); } catch { /* storage full */ }
  Object.assign(db, clean);
  save();
  return clean.sessions.length;
}

export function canUndoRestore() {
  try {
    return !!localStorage.getItem(PREV_KEY);
  } catch {
    return false;
  }
}

export function undoRestore() {
  const prev = localStorage.getItem(PREV_KEY);
  if (!prev) return false;
  Object.assign(db, normalizeDB(JSON.parse(prev)));
  save();
  localStorage.removeItem(PREV_KEY);
  return true;
}

export function wipeAll() {
  Object.assign(db, emptyDB());
  save();
}

function csvCell(v) {
  let s = String(v ?? '');
  if (/^[=+@]/.test(s)) s = `'${s}`; // keep spreadsheets from treating text as a formula
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export async function exportCSV({ share = false } = {}) {
  const header = ['date', 'center', 'lane', 'ball', 'oil', 'game', 'game_score', 'frame', 'ball_in_frame',
    'pins_down', 'pins_left', 'feet_board', 'arrow_board', 'breakpoint_board', 'pin_hit', 'speed_mph', 'ball_used', 'tags', 'note', 'session_notes', 'league',
    'oil_length_ft', 'frame_lane'];
  // Your ball's name when it was logged, else the session's house ball it was thrown with, else
  // whether it was the spare ball or the strike ball.
  const ballUsed = (shot, s) => {
    const ball = ballById(db.balls, shot.ball);
    if (ball) return ballLabel(ball, db.balls);
    if (shot.spareBall == null) return '';
    return sessionHouseBall(s, shot.spareBall, db.balls) ?? (shot.spareBall ? 'spare' : 'strike');
  };
  const rows = [header];
  for (const s of db.sessions) {
    s.games.forEach((g, gi) => {
      g.frames.forEach((shots, fi) => {
        const k = knocked(shots);
        const lane = laneOfFrame(s, g, fi) ?? '';
        shots.forEach((shot, si) => {
          rows.push([s.date, s.center, s.lane, s.ball, s.oil, gi + 1, g.score, fi + 1, si + 1, k[si],
            shot.unknown ? 'unknown' : shot.standing.join(' '), shot.feet, shot.target, shot.breakpoint, shot.hit, shot.speed, ballUsed(shot, s),
            (shot.tags || []).join('; '), shot.note, s.notes, s.league ? 'yes' : '', s.oilLength, lane]);
        });
      });
      // A typed score with no balls logged: one row, so the game isn't missing from the file.
      if (g.typed != null && !g.frames.some((shots) => shots.length)) {
        rows.push([s.date, s.center, s.lane, s.ball, s.oil, gi + 1, g.score, ...Array(12).fill(''), s.notes, s.league ? 'yes' : '', s.oilLength, '']);
      }
    });
  }
  // Spare practice tries follow, with "practice" in the game column.
  for (const p of db.practice) {
    rows.push([p.date, '', '', '', '', 'practice', '', '', 2, p.made ? p.leave.length : '',
      p.made ? '' : p.leave.join(' '), p.feet, p.target, '', '', '', '', '', '', '', '', '', '']);
  }
  const text = rows.map((r) => r.map(csvCell).join(',')).join('\r\n');
  await deliver(new Blob(['﻿' + text], { type: 'text/csv' }), `bowling-shots-${todayISO()}.csv`, share);
}
