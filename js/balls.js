// Your bowling balls (db.balls): the list you pick from when you start a session and, with What
// to log: Everything, on each ball. Also when each one is due for care. Pure functions, no DOM.
//
// ball = { id, name, weight (lb) | null, role: 'strike'|'spare', cover: 'reactive'|'urethane'|'plastic',
//          retired, care: { surface, oil } }
//   care holds how many games the ball had when its surface was last refreshed / its oil taken
//   out (null: never, so every game counts).
// A session names its balls (session.ball, session.spareBallName) so the Stats filters keep
// working; a ball logged on its own throw saves the ball's id (shot.ball).

import { plural } from './util.js';

// Rules of thumb for how often a ball needs care, in games, by its cover. A reactive cover soaks
// up oil and its surface wears, so it loses hook; urethane wears more slowly and soaks up little;
// plastic needs nothing but a wipe.
export const COVERS = [
  { key: 'reactive', label: 'Reactive', surface: 60, oil: 90 },
  { key: 'urethane', label: 'Urethane', surface: 90, oil: null },
  { key: 'plastic', label: 'Plastic', surface: null, oil: null },
];
export const ROLES = [
  { key: 'strike', label: 'Strike ball' },
  { key: 'spare', label: 'Spare ball' },
];
export const CARE = [
  { key: 'surface', label: 'Surface refresh', done: 'Surface refreshed today' },
  { key: 'oil', label: 'Oil extraction', done: 'Oil taken out today' },
];
export const MAX_BALLS = 30;

const coverOf = (ball) => COVERS.find((c) => c.key === ball.cover) ?? COVERS[0];
const nameKey = (name) => String(name ?? '').trim().toLowerCase();
const sameName = (a, b) => !!nameKey(a) && nameKey(a) === nameKey(b);

// The balls you still use (not retired), optionally only strike or spare balls.
export function activeBalls(balls, role = null) {
  return balls.filter((b) => !b.retired && (!role || b.role === role));
}

export function ballById(balls, id) {
  return id ? balls.find((b) => b.id === id) ?? null : null;
}

export function ballByName(balls, name) {
  return balls.find((b) => sameName(b.name, name)) ?? null;
}

// "Storm Phaze II · 15 lb · Reactive", escaped by the caller.
export function ballDetails(ball) {
  return [ball.weight && `${ball.weight} lb`, coverOf(ball).label].filter(Boolean).join(' · ');
}

// Finished games bowled with `ball`: in a session that names it, or with a throw logged with it.
export function gamesWith(sessions, ball) {
  let n = 0;
  for (const s of sessions) {
    const named = sameName(s.ball, ball.name) || sameName(s.spareBallName, ball.name);
    for (const g of s.games) {
      if (g.done && (named || g.frames.some((shots) => shots.some((x) => x.ball === ball.id)))) n++;
    }
  }
  return n;
}

// Each kind of care this ball's cover needs: { key, label, done, every, since, due }.
export function careStatus(ball, games) {
  const cover = coverOf(ball);
  return CARE.filter((c) => cover[c.key]).map((c) => {
    const since = Math.max(0, games - (ball.care?.[c.key] ?? 0));
    return { ...c, every: cover[c.key], since, due: since >= cover[c.key] };
  });
}

// The care that's due now, for the ball list and the coach: [{ ball, games, care: [...] }],
// over the balls you still use.
export function careReminders(balls, sessions) {
  return activeBalls(balls)
    .map((ball) => {
      const games = gamesWith(sessions, ball);
      return { ball, games, care: careStatus(ball, games).filter((c) => c.due) };
    })
    .filter((x) => x.care.length);
}

// "64 games since its last surface refresh" for one due item.
export const careText = (c) => `${plural(c.since, 'game')} since its last ${c.label.toLowerCase()}`;

// A ball was renamed: sessions (and what Home repeats) that named it follow.
export function renameInSessions(db, from, to) {
  if (!nameKey(from) || sameName(from, to)) return;
  for (const s of db.sessions) {
    if (sameName(s.ball, from)) s.ball = to;
    if (sameName(s.spareBallName, from)) s.spareBallName = to;
  }
  if (sameName(db.settings.last?.ball, from)) db.settings.last.ball = to;
  if (sameName(db.settings.last?.spareBallName, from)) db.settings.last.spareBallName = to;
}

// Whether `ball` was ever used: named by a session or logged on a throw. Used balls are retired
// rather than deleted, so their games keep their ball.
export function ballUsed(sessions, ball) {
  return sessions.some((s) => sameName(s.ball, ball.name) || sameName(s.spareBallName, ball.name)
    || s.games.some((g) => g.frames.some((shots) => shots.some((x) => x.ball === ball.id))));
}
