// Checks and repairs a stored or restored database so the screens can trust its shape.
// Anything untrustworthy (bad ids, out-of-range numbers, impossible pins) is dropped or
// recomputed here instead of reaching the UI. Scores and "done" are always recomputed from the
// balls; only a final score typed in for a game without all its balls is kept as it is.

import { frameDone, pinsBefore, scoreGame, gameDone, maxScore, leaveUnknown, ALL_PINS } from './scoring.js';
import { LEAGUE_DEFAULTS } from './league.js';
import { GOAL_TYPES } from './goals.js';
import { HITS, LOG_LEVELS, LANE_TAGS } from './terms.js';
import { laneKey } from './lanenotes.js';
import { uid, todayISO } from './util.js';

const ID = /^\w{1,40}$/;
const DATE = /^\d{4}-\d{2}-\d{2}$/;
const HIT_KEYS = new Set(HITS.map((h) => h.key));
// App themes; the first is the default.
export const SKINS = ['classic', 'minimal'];

const isObj = (v) => !!v && typeof v === 'object' && !Array.isArray(v);
const int = (v, min, max) => (Number.isInteger(v) && v >= min && v <= max ? v : null);
const num = (v, min, max) => (typeof v === 'number' && Number.isFinite(v) && v >= min && v <= max ? v : null);
const text = (v, max) => (typeof v === 'string' ? v.slice(0, max) : '');
const date = (v) => (typeof v === 'string' && DATE.test(v) ? v : null);

function freshId(id, seen) {
  const out = typeof id === 'string' && ID.test(id) && !seen.has(id) ? id : uid();
  seen.add(out);
  return out;
}

// `unknown` (entered by its count) is kept only where it means something: pins left, and not
// all of a known rack. A strike, a spare and "all still up" are known exactly, unless the pins
// it was thrown at were stand-ins themselves (`fromUnknown`: the ball before it was entered by
// its count). A ball after such a one can still have its own pins: they were seen.
function normShot(raw, before, fromUnknown = false) {
  const r = isObj(raw) ? raw : {};
  const allowed = new Set(before);
  const standing = [...new Set(Array.isArray(r.standing) ? r.standing : [])]
    .filter((p) => allowed.has(p))
    .sort((a, b) => a - b);
  const unknown = r.unknown === true && standing.length > 0 && (fromUnknown || standing.length < before.length);
  return {
    standing,
    ...(unknown ? { unknown: true } : {}),
    feet: int(r.feet, 1, 39),
    target: int(r.target, 1, 39),
    breakpoint: int(r.breakpoint, 1, 39),
    hit: HIT_KEYS.has(r.hit) ? r.hit : null,
    speed: num(r.speed, 0, 40),
    // Thrown with the spare ball (true) or the strike ball (false), when that was logged.
    ...(typeof r.spareBall === 'boolean' ? { spareBall: r.spareBall } : {}),
    tags: Array.isArray(r.tags) ? r.tags.filter((t) => typeof t === 'string').slice(0, 12).map((t) => t.slice(0, 40)) : [],
    note: text(r.note, 200),
  };
}

function normFrames(raw) {
  const frames = Array.from({ length: 10 }, () => []);
  const src = Array.isArray(raw) ? raw : [];
  for (let f = 0; f < 10; f++) {
    const shots = frames[f];
    for (const rawShot of Array.isArray(src[f]) ? src[f] : []) {
      if (frameDone(f, shots)) break;
      shots.push(normShot(rawShot, pinsBefore(shots, shots.length), leaveUnknown(shots, shots.length)));
    }
    // Balls in later frames are impossible until this frame is finished.
    if (!frameDone(f, shots)) break;
  }
  return frames;
}

// A game is finished when its ten frames are, or when its final score was typed in (`typed`)
// because not every ball was logged. A typed score on a complete game isn't needed, and one
// below what the logged frames already add up to, or above what they still allow, is
// impossible: those are dropped.
function normGame(raw, seen) {
  const r = isObj(raw) ? raw : {};
  const frames = normFrames(r.frames);
  const complete = gameDone(frames);
  const logged = scoreGame(frames).total;
  const typed = complete ? null : int(r.typed, logged, maxScore(frames));
  const game = { id: freshId(r.id, seen), frames, done: complete || typed != null, score: typed ?? logged };
  if (typed != null) game.typed = typed;
  return game;
}

function normSession(raw, seen) {
  if (!isObj(raw) || !Array.isArray(raw.games)) throw new Error('The backup file looks damaged.');
  const gameIds = new Set();
  return {
    id: freshId(raw.id, seen),
    date: date(raw.date) ?? todayISO(),
    center: text(raw.center, 80),
    lane: text(raw.lane, 10),
    ball: text(raw.ball, 80),
    oil: text(raw.oil, 40) || 'Unknown',
    notes: text(raw.notes, 1000),
    league: raw.league === true,
    games: raw.games.map((g) => normGame(g, gameIds)),
  };
}

// One spare-practice try: the leave you tried, whether you made it (or which way it missed),
// and your line.
function normAttempt(raw, seen) {
  if (!isObj(raw)) return null;
  const leave = [...new Set(Array.isArray(raw.leave) ? raw.leave : [])].filter((p) => ALL_PINS.includes(p)).sort((a, b) => a - b);
  if (!leave.length) return null;
  const made = raw.made === true;
  return {
    id: freshId(raw.id, seen),
    date: date(raw.date) ?? todayISO(),
    leave,
    made,
    miss: !made && ['left', 'right'].includes(raw.miss) ? raw.miss : null,
    feet: int(raw.feet, 1, 39),
    target: int(raw.target, 1, 39),
  };
}

// A lane note. Lane notes without a lane are dropped, and the newest note wins when a
// center and lane have more than one.
function normLaneNote(raw, seen) {
  if (!isObj(raw)) return null;
  const lane = text(raw.lane, 10).trim();
  if (!lane) return null;
  const tags = Array.isArray(raw.tags) ? raw.tags : [];
  return {
    id: freshId(raw.id, seen),
    center: text(raw.center, 80).trim(),
    lane,
    verdict: ['avoid', 'good'].includes(raw.verdict) ? raw.verdict : null,
    tags: LANE_TAGS.filter((t) => tags.includes(t)),
    text: text(raw.text, 200),
    date: date(raw.date) ?? todayISO(),
  };
}

function normLaneNotes(raw, seen) {
  const byLane = new Map();
  for (const x of Array.isArray(raw) ? raw : []) {
    const note = normLaneNote(x, seen);
    if (!note) continue;
    const k = laneKey(note.center, note.lane);
    if (!byLane.has(k) || note.date >= byLane.get(k).date) byLane.set(k, note);
  }
  return [...byLane.values()];
}

// `gameIds` are the games that exist: a goal can't stay credited to a game that's gone.
function normGoals(raw, gameIds) {
  const out = [];
  for (const g of Array.isArray(raw) ? raw : []) {
    const type = isObj(g) && GOAL_TYPES.find((t) => t.key === g.key);
    const target = type && num(g.target, 0, type.max);
    if (target == null || out.some((x) => x.key === type.key)) continue;
    out.push({ key: type.key, target, reachedOn: date(g.reachedOn), reachedGame: gameIds.has(g.reachedGame) ? g.reachedGame : null });
  }
  return out;
}

// League settings: whether they're on, the handicap rule (pct % of base), when the season
// started, and a book average typed in from the league sheet (null: the app works it out).
function normLeague(raw) {
  const r = isObj(raw) ? raw : {};
  return {
    on: r.on === true,
    base: int(r.base, 150, 300) ?? LEAGUE_DEFAULTS.base,
    pct: int(r.pct, 10, 100) ?? LEAGUE_DEFAULTS.pct,
    seasonStart: date(r.seasonStart),
    average: int(r.average, 0, 300),
  };
}

// The database as JSON, without a ball's empty details (no feet, no tags, no note...): about 60%
// smaller, which keeps years of games well inside the browser's storage limit. normalizeDB
// fills them back in when the data is read.
const SHOT_DETAILS = new Set(['feet', 'target', 'breakpoint', 'hit', 'speed', 'spareBall', 'tags', 'note']);
function leaveOutEmpty(key, value) {
  const empty = value === null || value === '' || (Array.isArray(value) && value.length === 0);
  return empty && SHOT_DETAILS.has(key) && Array.isArray(this.standing) ? undefined : value;
}
export function compactJSON(data, space) {
  return JSON.stringify(data, leaveOutEmpty, space);
}

// Throws if `data` isn't a Bowling Tracker database at all; otherwise returns a clean copy.
export function normalizeDB(data) {
  if (!isObj(data) || !Array.isArray(data.sessions)) throw new Error('This file is not a Bowling Tracker backup.');
  const s = isObj(data.settings) ? data.settings : {};
  const last = isObj(s.last) ? s.last : {};
  const seen = new Set();
  const sessions = data.sessions.map((x) => normSession(x, seen)).sort((a, b) => a.date.localeCompare(b.date));
  const gameIds = new Set(sessions.flatMap((x) => x.games.map((g) => g.id)));
  return {
    version: 1,
    settings: {
      hand: s.hand === 'L' ? 'L' : 'R',
      last: { center: text(last.center, 80), ball: text(last.ball, 80), oil: text(last.oil, 40), league: last.league === true },
      sessionsSinceBackup: int(s.sessionsSinceBackup, 0, 1e6) ?? 0,
      lastBackup: date(s.lastBackup),
      keepAwake: s.keepAwake !== false,
      haptics: s.haptics !== false,
      skin: SKINS.includes(s.skin) ? s.skin : SKINS[0],
      seenVersion: typeof s.seenVersion === 'string' && /^v[\w-]{1,30}$/.test(s.seenVersion) ? s.seenVersion : null,
      // Older versions had quick mode on or off: on becomes Pins only, off the Feet & arrow default.
      // Score only was a choice for one version: Frame scores is the nearest one now.
      log: LOG_LEVELS.some((l) => l.key === s.log) ? s.log : s.log === 'score' ? 'frames' : s.quick === true ? 'pins' : 'line',
      speedUnit: s.speedUnit === 'mph' ? 'mph' : 'kph',
      goals: normGoals(s.goals, gameIds),
      league: normLeague(s.league),
    },
    sessions,
    practice: (Array.isArray(data.practice) ? data.practice : []).slice(-20000).map((x) => normAttempt(x, seen)).filter(Boolean),
    laneNotes: normLaneNotes(data.laneNotes, seen),
  };
}
