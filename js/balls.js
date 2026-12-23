// Your bowling balls (db.balls): the list you pick from when you start a session and, with What
// to log: Everything, on each ball. Also when each one is due for care. Pure functions, no DOM.
//
// ball = { id, name, weight (lb) | null, role: 'strike'|'spare', cover: 'reactive'|'urethane'|'plastic',
//          retired, care: { surface, oil } }
//   care holds how many games the ball had when its surface was last refreshed / its oil taken
//   out (null: never, so every game counts).
// A session names its balls (session.ball, session.spareBallName) so the Stats filters keep
// working; a ball logged on its own throw saves the ball's id (shot.ball). The name a session
// keeps is the ball's label (ballLabel): its name, plus its weight when two balls share a name.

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

// "Phaze II (15 lb)": the name with the weight, for two balls of the same name.
const withWeight = (ball) => (ball.weight ? `${ball.name} (${ball.weight} lb)` : ball.name);
const hasTwin = (ball, balls) => balls.some((b) => b !== ball && sameName(b.name, ball.name));

// How a ball is named in sessions and wherever one is picked: its name, or "Phaze II (15 lb)"
// when another of your balls has the same name. Pass all your balls (db.balls), not a part of
// them, so a ball has the same label everywhere.
export function ballLabel(ball, balls) {
  return hasTwin(ball, balls) ? withWeight(ball) : ball.name;
}

// The ball a session names: by its name with the weight, or by its name alone when no other
// ball in `balls` has it.
export function ballByName(balls, name) {
  return balls.find((b) => sameName(withWeight(b), name))
    ?? balls.find((b) => sameName(b.name, name) && !hasTwin(b, balls)) ?? null;
}

// Why a ball can't be saved under `name` and `weight`, or null when it can. Two balls may share a
// name when both have a weight and the weights differ. `self` is the ball being edited (or null).
export function twinProblem(balls, self, name, weight) {
  const same = balls.filter((b) => b !== self && sameName(b.name, name));
  if (!same.length) return null;
  if (!weight) return `You already have a ball called ${same[0].name}. If this one weighs differently, type its weight.`;
  const noWeight = same.find((b) => !b.weight);
  if (noWeight) return `You already have a ${noWeight.name} with no weight. Give it its weight first (tap Edit), then save this one.`;
  const sameWeight = same.find((b) => b.weight === weight);
  if (sameWeight) return `You already have a ${sameWeight.name} at ${weight} lb.`;
  return null;
}

// "Storm Phaze II · 15 lb · Reactive", escaped by the caller.
export function ballDetails(ball) {
  return [ball.weight && `${ball.weight} lb`, coverOf(ball).label].filter(Boolean).join(' · ');
}

// Finished games bowled with `ball`: in a session that names it, or with a throw logged with it.
// `balls`: all your balls, to know the ball's label.
export function gamesWith(sessions, ball, balls = [ball]) {
  const label = ballLabel(ball, balls);
  let n = 0;
  for (const s of sessions) {
    const named = sameName(s.ball, label) || sameName(s.spareBallName, label);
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
      const games = gamesWith(sessions, ball, balls);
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

// After balls were added, renamed, reweighed or deleted: sessions follow each ball whose label
// changed. `before` maps ball id → its label before the change.
export function relabelSessions(db, before) {
  for (const b of db.balls) {
    const was = before.get(b.id);
    if (was) renameInSessions(db, was, ballLabel(b, db.balls));
  }
}
export const labelsOf = (balls) => new Map(balls.map((b) => [b.id, ballLabel(b, balls)]));

// A house ball (the bowling center's, not one of yours) isn't kept in db.balls: a session names
// it, as "House ball 12 lb", or "House ball" when its weight wasn't given.
export const HOUSE_MIN = 6;
export const HOUSE_MAX = 16;
export const houseLabel = (weight) => (weight ? `House ball ${weight} lb` : 'House ball');

// For a session's ball name: { weight } (null when not given) if it's a house ball, else null.
export function houseWeight(name) {
  const m = /^house ball(?:\s+(\d+)\s*lb)?$/i.exec(String(name ?? '').trim());
  return m ? { weight: m[1] ? Number(m[1]) : null } : null;
}

// The house ball a session names as its ball (spare false) or its spare ball (spare true), or
// null. A throw with no ball of yours that says which (shot.spareBall) was thrown with it.
// `balls`: all your balls, so one of yours called "House ball" isn't taken for the center's.
export function sessionHouseBall(session, spare, balls) {
  const name = spare ? session?.spareBallName : session?.ball;
  return houseWeight(name) && !ballByName(balls, name) ? name : null;
}

// The weight of the last house ball you bowled with, to start the weight box from, or null.
export function lastHouseWeight(sessions) {
  for (let i = sessions.length - 1; i >= 0; i--) {
    for (const name of [sessions[i].ball, sessions[i].spareBallName]) {
      const w = houseWeight(name)?.weight;
      if (w) return w;
    }
  }
  return null;
}

// Whether `ball` was ever used: named by a session or logged on a throw. Used balls are retired
// rather than deleted, so their games keep their ball.
export function ballUsed(sessions, ball, balls = [ball]) {
  const label = ballLabel(ball, balls);
  return sessions.some((s) => sameName(s.ball, label) || sameName(s.spareBallName, label)
    || s.games.some((g) => g.frames.some((shots) => shots.some((x) => x.ball === ball.id))));
}
