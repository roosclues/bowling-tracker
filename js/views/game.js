// Game entry: record each ball. What to log (db.settings.log) picks what's asked: pins only,
// pins + feet & arrow (the default), or everything (breakpoint, pin hit, speed, how it felt).
// It's a line under the frame heading that unfolds the choices.
// Pins only hides the line and doesn't pre-fill it, so new balls are saved with pins only.
// Spare balls get a suggested line from the 3-6-9 system, adjusted by your own tries; a missed
// spare can say which way it went. A line carried over from the last ball shows as one row,
// with buttons to move feet or arrow a board (or a box to type the board), until you tap Change.
// After the game, the summary opens balls here to add details (#/edit/…), one at a time or
// stepping through every ball without feet or arrow (#/review/…). Any ball's pins can be fixed,
// during or after the game: a fix that changes the frame (a strike that was really a 9) asks
// for the balls the frame now needs, and is saved in one go once the frame is complete.
// With your balls saved (My balls), Which ball lists them, and tonight's house ball. On a pair
// of lanes, a line under the frame says which lane you're on, worked out from the lane the game
// started on.

import { db, save, findSession, findGame, refreshScore, stampReachedGoals, unstampGoals } from '../storage.js';
import { nextShot, pinsBefore, isFreshRack, scoreGame, frameDone, repairFrame, countShot, leaveUnknown, withSeen } from '../scoring.js';
import { strikeLineFor, spareAimFor, laneOfFrame } from '../stats.js';
import { activeBalls, ballById, ballByName, ballLabel, sessionHouseBall } from '../balls.js';
import { laneLabel, pairLanes } from '../lanenotes.js';
import { mountLane, boardOf } from '../lane.js';
import { mountPins } from '../pins.js';
import { scoreboardHTML } from '../scoreboard.js';
import { HITS, HIT_HINT, TAG, TAGS, infoButton, logLabel } from '../terms.js';
import { topbar, icon, aimHTML, logChips } from '../ui.js';
import { buzz, celebrate } from '../device.js';
import { esc, toast, go, plural, tapGuard, toSpeedUnit, fromSpeedUnit, SPEED_UNITS } from '../util.js';

const HINT_GAMES = 3; // finished games before the how-to hints are hidden

let draft = null;     // shot being entered, keyed to game + position
let editing = null;   // { gid, frame, shot } when changing an earlier ball
let moreOpen = false; // remember whether "More details" is expanded
let logOpen = false;  // whether the What to log line is unfolded
let undone = [];      // balls taken back with Undo, newest last: { key, shot }
let reviewing = false; // stepping through the balls without a line, after the game
// A pin fix that left its frame needing more balls: { gid, frame, shots, original }. Nothing is
// saved until the frame is complete (saved data can't hold a half-done frame before later ones).
let fixing = null;
// The new ball you were entering when you pressed Undo or went to change an earlier ball:
// { key, draft }. It comes back when you get back to it.
let stash = null;
const once = tapGuard(); // ignore a second Save/Undo tap that lands right after the first

const hasLine = (shot) => shot.feet != null && shot.target != null;
const isMissed = (tag) => tag === TAG.missedLeft || tag === TAG.missedRight;

// Forgets any ball being entered or taken back (the summary's "Log the balls instead" reopens
// a game, and what was pending before its score was typed shouldn't come back).
export function resetEntry() {
  draft = null;
  undone = [];
  stash = null;
}

// Balls in `game` without feet or arrow, in order, starting at position `from`.
export function ballsWithoutLine(game, from = { frame: 0, shot: 0 }) {
  const out = [];
  game.frames.forEach((shots, frame) => shots.forEach((shot, s) => {
    if (hasLine(shot) || frame < from.frame || (frame === from.frame && s < from.shot)) return;
    out.push({ frame, shot: s });
  }));
  return out;
}

// The nearest earlier ball of the same kind (first ball or spare ball) in this game that has
// a line. Filling in a game afterwards starts each ball from it, since most balls repeat it.
function earlierLine(game, frame, shot, fresh) {
  for (let f = frame; f >= 0; f--) {
    const shots = game.frames[f];
    for (let s = (f === frame ? shot : shots.length) - 1; s >= 0; s--) {
      if (isFreshRack(shots, s) === fresh && hasLine(shots[s])) return { shot: shots[s], frame: f, index: s };
    }
  }
  return null;
}

// Most recent ball of the same kind with a line recorded, to pre-fill feet and arrow.
// First balls copy the last first ball; spare balls prefer the last spare at the same leave,
// and with `exact` take only that.
function lastLine(fresh, leave, exact = false) {
  let fallback = null;
  for (let si = db.sessions.length - 1; si >= 0; si--) {
    const games = db.sessions[si].games;
    for (let gi = games.length - 1; gi >= 0; gi--) {
      const frames = games[gi].frames;
      for (let f = 9; f >= 0; f--) {
        const shots = frames[f];
        for (let s = shots.length - 1; s >= 0; s--) {
          const shot = shots[s];
          if (isFreshRack(shots, s) !== fresh || (shot.feet == null && shot.target == null)) continue;
          // A leave entered by its count isn't a known leave: its stand-in pins match nothing.
          if (fresh || (!leaveUnknown(shots, s) && pinsBefore(shots, s).join('-') === leave)) return shot;
          if (!exact) fallback ??= shot;
        }
      }
    }
  }
  return fallback;
}

// `restored` marks a ball that was already saved once (taken back with Undo, or being
// edited): its details are kept even when What to log doesn't show them.
function draftFrom(shot, key, restored = false) {
  return {
    key,
    restored,
    standing: new Set(shot?.standing ?? []),
    // Entered by its count ("Not sure which pins?"): `down` pins knocked down, worked out from
    // `standing` when the keypad first shows.
    byCount: !!shot?.unknown,
    down: null,
    feet: shot?.feet ?? null,
    target: shot?.target ?? null,
    breakpoint: shot?.breakpoint ?? null,
    hit: shot?.hit ?? null,
    speed: shot?.speed ?? null,
    spareBall: shot?.spareBall ?? null, // thrown with the spare ball (true) or the strike ball (false)
    ball: shot?.ball ?? null, // which of your balls (its id), when you've saved them
    tags: [...(shot?.tags ?? [])],
    note: shot?.note ?? '',
    lineOpen: false, // a carried-over line shows as one row until Change opens the lane
    level: db.settings.log, // What to log when it was made: see relevel
  };
}

// What to log changed under a new ball: what the new choice still shows stays as you set it,
// and what it hides is cleared, so nothing you can't see is saved. Frame scores and Pins only
// hide the line and every detail; Feet & arrow hides the breakpoint, pin hit, which ball,
// speed, feel and note (a spare ball keeps which way it missed). Empty feet and arrow start
// from your last line again, and with Everything an unset "which ball" from your last ball.
function relevel(d, level, fresh, available, session) {
  if (level === 'pins' || level === 'frames') {
    Object.assign(d, { feet: null, target: null, breakpoint: null, hit: null, speed: null, spareBall: null, ball: null, tags: [], note: '' });
  } else {
    if (level === 'line') Object.assign(d, { breakpoint: null, hit: null, speed: null, spareBall: null, ball: null, note: '', tags: fresh ? [] : d.tags.filter(isMissed) });
    if (d.feet == null && d.target == null) {
      const carry = newDraft(d.key, fresh, available, false, session);
      d.feet = carry.feet;
      d.target = carry.target;
    }
    if (level === 'all' && d.spareBall == null && d.ball == null) Object.assign(d, ballDefault(fresh, session));
  }
  d.level = level;
  d.lineOpen = false;
}

// A new ball starts with your last feet and arrow, except with Pins only, where nothing is
// shown so nothing should be saved that you didn't see. A spare ball at a leave you haven't
// logged before starts on the spare aim from your strike line, rather than the line of a
// different spare; with no strike line yet, it falls back to your last spare ball.
// `fromUnknown`: the pins it's thrown at are stand-ins (the ball before was entered by its
// count), so there's no leave to match or aim at: it starts from your last spare ball.
function newDraft(key, fresh, available, fromUnknown = false, session = null) {
  if (db.settings.log === 'pins' || db.settings.log === 'frames') return draftFrom(null, key);
  const leave = fromUnknown ? null : available.join('-');
  let carry = lastLine(fresh, leave, true);
  if (!carry && !fresh) {
    carry = (!fromUnknown && strikeLineFor(db.sessions) && spareAimFor(available, db.sessions, db.practice, db.settings.hand)) || lastLine(fresh, leave);
  }
  // Which ball is only asked with Everything, so it only carries over there.
  return draftFrom({ feet: carry?.feet, target: carry?.target, ...(db.settings.log === 'all' ? ballDefault(fresh, session) : {}) }, key);
}

// Which ball a new ball starts with (What to log: Everything): { ball, spareBall }.
// With your balls saved: the last ball of the same kind (first ball or spare ball) this session
// that says which of your balls, or which of tonight's house balls, it was; else the session's
// ball for it (its spare ball, if it has one, for a spare). Without: strike or spare ball, as
// your last ball of that kind.
function ballDefault(fresh, session) {
  const mine = activeBalls(db.balls);
  if (!mine.length || !session) return { ball: null, spareBall: lastSpareBall(fresh) };
  const house = houseChoices(session, fresh);
  for (let gi = session.games.length - 1; gi >= 0; gi--) {
    for (let f = 9; f >= 0; f--) {
      const shots = session.games[gi].frames[f];
      for (let i = shots.length - 1; i >= 0; i--) {
        const shot = shots[i];
        if (isFreshRack(shots, i) !== fresh) continue;
        const ball = mine.find((b) => b.id === shot.ball);
        if (ball) return { ball: ball.id, spareBall: ball.role === 'spare' };
        if (shot.ball == null && house.some((h) => h.spare === shot.spareBall)) return { ball: null, spareBall: shot.spareBall };
      }
    }
  }
  const name = (!fresh && session.spareBallName) || session.ball;
  const named = ballByName(mine, name);
  if (named) return { ball: named.id, spareBall: named.role === 'spare' };
  const h = house.find((x) => x.label === name);
  return { ball: null, spareBall: h ? h.spare : null };
}

// Tonight's house balls, for Which ball next to your own: the session's ball and spare ball when
// they're house balls. [{ spare, label }]: a throw with one saves no ball of yours, and spareBall
// says which of the two it was. When both are the same house ball there's one chip, which counts
// as the spare ball on a spare.
function houseChoices(session, fresh) {
  const list = [false, true]
    .map((spare) => ({ spare, label: sessionHouseBall(session, spare, db.balls) }))
    .filter((h) => h.label);
  if (list.length === 2 && list[0].label.toLowerCase() === list[1].label.toLowerCase()) return [{ spare: !fresh, label: list[0].label }];
  return list;
}

// `count`: the ball is entered by its count, { available, fromUnknown }: it gets that many
// stand-in pins and is marked unknown (countShot). Otherwise the pins tapped.
function shotFromDraft(d, fresh, count = null) {
  const pins = count ? countShot(count.available, d.down, count.fromUnknown) : { standing: [...d.standing].sort((a, b) => a - b) };
  return {
    ...pins,
    feet: d.feet,
    target: d.target,
    breakpoint: d.breakpoint,
    hit: fresh ? d.hit : null,
    speed: d.speed,
    spareBall: d.spareBall,
    ball: d.ball,
    // A spare that was made didn't miss either way.
    tags: !fresh && pins.standing.length === 0 ? d.tags.filter((t) => !isMissed(t)) : d.tags,
    note: d.note.trim(),
  };
}

// A stored mph speed as the speed box shows it, in the unit picked in Settings.
function speedValue(mph) {
  return mph == null ? '' : String(+toSpeedUnit(mph, db.settings.speedUnit).toFixed(1));
}

// The coach's second line under an item: the next step for someone past the basics.
const further = (text, id = '') => `<p class="hint further"${id ? ` id="${id}"` : ''}><strong>Going further:</strong> <span>${text}</span></p>`;
// The two lines under Pin hit follow the hit that's picked.
const hitHint = (key) => HITS.find((h) => h.key === key) ?? HIT_HINT;
// Which ball: [value saved as shot.spareBall, label], when you haven't saved your balls.
const BALLS = [[false, 'Strike ball'], [true, 'Spare ball']];
// Your balls for Which ball: the ones you still use, plus the one this ball was thrown with
// if it's been retired since.
const ballChoices = (d) => {
  const mine = activeBalls(db.balls);
  const was = ballById(db.balls, d.ball);
  return was && !mine.includes(was) ? [...mine, was] : mine;
};
// A house ball chip (from houseChoices) is on when no ball of yours is picked and spareBall is its.
const houseOn = (d, h) => d.ball == null && d.spareBall === h.spare;
// Beside "More details" while it's folded: the ball carried over from your last one is saved
// with this ball, so it's said there rather than saved unseen. `house`: tonight's house balls
// on offer.
const moreSub = (d, house) => {
  const ball = ballById(db.balls, d.ball);
  if (ball) return `optional · ${esc(ballLabel(ball, db.balls))}`;
  const h = house.find((x) => houseOn(d, x));
  if (h) return `optional · ${esc(h.label)}`;
  return d.spareBall == null ? 'optional' : `optional · ${d.spareBall ? 'spare ball' : 'strike ball'}`;
};

// More details (What to log: Everything). Each item says what it is in plain words, then one
// line for bowlers past the basics; the (i) buttons open the longer version.
function moreHTML(d, fresh, house) {
  const unit = db.settings.speedUnit;
  const tight = unit === 'mph' ? '0.5 mph' : '1 km/h';
  const hits = fresh ? `
    <div class="field">
      <label>Pin hit ${infoButton('hit')}</label>
      <div class="seg wrap" role="group" aria-label="Pin hit">
        ${HITS.map((h) => `<button type="button" class="chip${d.hit === h.key ? ' on' : ''}" data-hit="${h.key}" aria-pressed="${d.hit === h.key}">${h.label}</button>`).join('')}
      </div>
      <p class="hint" id="hitDesc">${hitHint(d.hit).desc}</p>
      ${further(hitHint(d.hit).more, 'hitMore')}
    </div>` : '';
  return `
    ${hits}
    <div class="field">
      <label>Which ball ${infoButton('whichBall')}</label>
      ${ballChoices(d).length ? `
      <div class="seg wrap ball-picks" role="group" aria-label="Which ball">
        ${ballChoices(d).map((b) => `<button type="button" class="chip${d.ball === b.id ? ' on' : ''}" data-ball-id="${b.id}" aria-pressed="${d.ball === b.id}">${esc(ballLabel(b, db.balls))}</button>`).join('')}
        ${house.map((h) => `<button type="button" class="chip${houseOn(d, h) ? ' on' : ''}" data-house="${h.spare ? 'spare' : 'strike'}" aria-pressed="${houseOn(d, h)}">${esc(h.label)}</button>`).join('')}
      </div>` : `
      <div class="seg" role="group" aria-label="Which ball">
        ${BALLS.map(([spare, label]) => `<button type="button" class="chip${d.spareBall === spare ? ' on' : ''}" data-ball="${spare ? 'spare' : 'strike'}" aria-pressed="${d.spareBall === spare}">${label}</button>`).join('')}
      </div>`}
      <p class="hint">The ball you threw this shot with. It carries over, so you only tap it when you switch.${ballChoices(d).length ? '' : ' Save your balls in Settings → My balls to see them here.'}</p>
      ${further('A plastic spare ball goes straight whatever the oil does, so corner pins stop depending on the lane.')}
    </div>
    <div class="field">
      <label for="speed">Ball speed (${SPEED_UNITS[unit]}) ${infoButton('speed')}</label>
      <input id="speed" type="number" inputmode="decimal" step="0.1" min="0" max="${unit === 'mph' ? 40 : 64}" placeholder="e.g. ${unit === 'mph' ? '15.2' : '24.5'}" value="${speedValue(d.speed)}">
      <p class="hint">From the lane's screen, if it shows one. Steady matters more than fast.</p>
      ${further(`Within ${tight} from ball to ball is a repeatable release. Slower late in a session usually means you're getting tired.`)}
    </div>
    <div class="field">
      <label>How it felt ${infoButton('feel')}</label>
      <div class="seg wrap" role="group" aria-label="How it felt">
        ${TAGS.map((t) => `<button type="button" class="chip${d.tags.includes(t) ? ' on' : ''}" data-tag="${esc(t)}" aria-pressed="${d.tags.includes(t)}">${esc(t)}</button>`).join('')}
      </div>
      <p class="hint">Tap what you noticed, right after the ball. One or two is plenty.</p>
      ${further('Stats → Feel shows your strike rate with each: that\'s how you find the one habit worth fixing.')}
    </div>
    <div class="field">
      <label for="note">Note</label>
      <input id="note" type="text" maxlength="200" placeholder="Anything to remember" value="${esc(d.note)}">
      ${further('Write the move you made and why. It\'s the first thing to read next time on this lane.')}
    </div>`;
}

// The ball your last ball of this kind (first ball, or spare ball) was thrown with, where
// that was logged: true for the spare ball, false for the strike ball, else null.
function lastSpareBall(fresh) {
  for (let si = db.sessions.length - 1; si >= 0; si--) {
    const games = db.sessions[si].games;
    for (let gi = games.length - 1; gi >= 0; gi--) {
      for (let f = 9; f >= 0; f--) {
        const shots = games[gi].frames[f];
        for (let s = shots.length - 1; s >= 0; s--) {
          if (isFreshRack(shots, s) === fresh && typeof shots[s].spareBall === 'boolean') return shots[s].spareBall;
        }
      }
    }
  }
  return null;
}

// The control with the keyboard focus, as a selector that finds it again after a redraw.
function focusSelector(root) {
  const el = document.activeElement;
  if (!el || !root.contains(el)) return null;
  if (el.id) return `#${el.id}`;
  const { act, log, nudge, d, f, s, count } = el.dataset;
  if (act) return `[data-act="${act}"]`;
  if (count !== undefined) return `[data-count="${count}"]`;
  if (log) return `[data-log="${log}"]`;
  if (nudge) return `[data-nudge="${nudge}"][data-d="${d}"]`;
  if (f !== undefined) return `[data-f="${f}"][data-s="${s}"]`;
  return null;
}

// Entry from the router: always start in "enter next ball" mode.
export function render(root, sid, gid) {
  editing = null;
  reviewing = false;
  fixing = null;
  draw(root, sid, gid);
}

// From the summary: change the details of one ball.
export function renderEdit(root, sid, gid, frame, shot) {
  const exists = !!findGame(sid, gid)?.frames[frame]?.[shot];
  editing = exists ? { gid, frame: Number(frame), shot: Number(shot) } : null;
  reviewing = false;
  fixing = null;
  draft = null;
  draw(root, sid, gid);
}

// From the summary: step through every ball without feet or arrow.
export function renderReview(root, sid, gid) {
  const game = findGame(sid, gid);
  const [first] = game ? ballsWithoutLine(game) : [];
  if (!first) {
    toast('Every ball already has its feet and arrow.');
    go(`#/summary/${sid}/${gid}`, { replace: true });
    return;
  }
  editing = { gid, ...first };
  reviewing = true;
  fixing = null;
  draft = null;
  draw(root, sid, gid);
}

function draw(root, sid, gid) {
  const session = findSession(sid);
  const game = findGame(sid, gid);
  if (!game) {
    root.innerHTML = `<div class="page"><p>Game not found.</p><a class="btn" href="#/">Home</a></div>`;
    return;
  }

  const pos = nextShot(game.frames);
  // Finished: all ten frames, or a final score typed in (its balls aren't entered or edited
  // until "Log the balls instead" on its summary takes the typed score away).
  if ((!pos && !editing) || game.typed != null) {
    go(`#/summary/${sid}/${gid}`, { replace: true });
    return;
  }

  const fix = fixing?.gid === gid ? fixing : null;
  const target = fix ? { frame: fix.frame, shot: fix.shots.length } : editing ?? pos;
  const shots = fix ? fix.shots : game.frames[target.frame];
  const available = pinsBefore(shots, target.shot);
  const fresh = isFreshRack(shots, target.shot);
  // The ball before it was entered by its count: `available` holds stand-ins, the right number
  // of pins but not the right ones. What may be standing is any pin that ball was thrown at.
  const fromUnknown = leaveUnknown(shots, target.shot);
  const candidates = fromUnknown ? pinsBefore(shots, target.shot - 1) : available;
  const key =`${gid}:${target.frame}:${target.shot}:${fix ? 'fix' : editing ? 'edit' : 'new'}`;
  if (!draft || draft.key !== key) {
    const top = undone[undone.length - 1];
    if (fix) {
      // A ball the fix needs: the line of the ball that was there before, the pins to tap
      // (even if that ball was entered by its count: the pins may be known this time).
      const was = fix.original[target.shot];
      draft = draftFrom(was ? { ...was, standing: [], unknown: false } : null, key, true);
    } else if (editing) {
      const was = shots[target.shot];
      draft = draftFrom(was, key, true);
      const prev = reviewing && !hasLine(was) ? earlierLine(game, target.frame, target.shot, fresh) : null;
      if (prev) {
        draft.feet ??= prev.shot.feet;
        draft.target ??= prev.shot.target;
        // What was filled in, for the note above the pins: this ball may have had one of the two.
        draft.copiedFrom = { ...prev, what: was.feet != null ? 'Arrow' : was.target != null ? 'Feet' : 'Feet and arrow' };
      }
    } else if (top?.key === key) draft = draftFrom(top.shot, key, true);
    else if (stash?.key === key) {
      draft = stash.draft;
      undone = [];
    } else {
      undone = [];
      draft = newDraft(key, fresh, available, fromUnknown, session);
    }
    if (stash?.key === key) stash = null;
    // The balls before it may have changed since (re-entered after Undo, or fixed): only pins
    // still standing can be left by this one.
    if (!editing) for (const p of [...draft.standing]) if (!candidates.includes(p)) draft.standing.delete(p);
  }
  // What to log changed since this new ball was started (here, or in Settings).
  if (!editing && !draft.restored && draft.level !== db.settings.log) relevel(draft, db.settings.log, fresh, available, session);
  const d = draft;
  // The game is over and a ball is being filled in from the summary.
  const finished = !pos;
  const left = reviewing ? ballsWithoutLine(game, target).length : 0;
  const summaryHash = `#/summary/${sid}/${gid}`;
  // Editing always shows every detail, so an earlier ball's details can always be fixed.
  const level = editing ? 'all' : db.settings.log;
  // Frame scores and Pins only ask for no line.
  const pinsOnly = level === 'pins' || level === 'frames';
  // A ball by its count, on a keypad instead of the pins: every ball with Frame scores, and a
  // ball you chose it for ("Not sure which pins?"). Everywhere else the pins are shown, also
  // after a ball entered by its count (`seenAfterCount`): any pin it was thrown at can be
  // tapped, up to the number it left, and saving tells that ball which pins they were.
  const countOnly = level === 'frames';
  const byCount = countOnly || d.byCount;
  const seenAfterCount = fromUnknown && !byCount;
  const tooMany = () => seenAfterCount && d.standing.size > available.length;
  const tooManyText = `Only ${plural(available.length, 'pin')} ${available.length === 1 ? 'was' : 'were'} left`;
  if (byCount) d.down = Math.max(0, Math.min(available.length, d.down ?? available.length - d.standing.size));
  // With Frame scores there's nothing else to enter, so a tap on the keypad saves the ball.
  const tapSaves = countOnly;
  const pinsLeft = () => (byCount ? available.length - d.down : d.standing.size);
  const toShot = () => shotFromDraft(d, fresh, byCount ? { available, fromUnknown } : null);
  const hand = db.settings.hand;
  // A new ball with its line already filled in shows it as one row; Change opens the lane.
  const compact = !pinsOnly && !editing && !d.lineOpen && hasLine(d);
  const last = pinsOnly || editing ? null : lastLine(fresh, fromUnknown ? null : available.join('-'));
  // No spare aim at pins that aren't known.
  const aim = fresh || editing || fromUnknown ? null : spareAimFor(available, db.sessions, db.practice, hand);
  const n = available.length;
  const countKey = (k, label, name, wide = false) => `<button type="button" class="chip${wide ? ' wide' : ''}${!tapSaves && d.down === k ? ' on' : ''}" data-count="${k}" aria-label="${name}"${tapSaves ? '' : ` aria-pressed="${d.down === k}"`}>${label}</button>`;
  const countPad = () => `
        <div class="count-pad" id="countPad" role="group" aria-label="Pins knocked down">
          ${countKey(n, fresh ? 'X · Strike' : '/ · Spare', fresh ? 'Strike' : 'Spare', true)}
          ${Array.from({ length: n }, (_, i) => n - 1 - i).map((k) => countKey(k, k, plural(k, 'pin'))).join('')}
        </div>`;
  // Under the line row: "On your spare aim" while the line is on it, or the aim with Use when
  // it isn't. Both take one line, so a nudge never moves the buttons under your finger.
  const aimRow = () => (d.feet === aim.feet && d.target === aim.target
    ? `<p class="aim" id="aim">${icon('target', 18)}<span>On your spare aim</span>${infoButton('spareAim')}</p>`
    : aimHTML(aim, { use: true }));
  // On a spare you're missing, which way it went (optional): the spare aim learns from it.
  // Only with your feet logged, since the aim needs to know where you stood.
  const missRow = !fresh && !pinsOnly && !editing;
  // Feet or arrow one board left or right, or typed in the box between. Boards count from the
  // hand side, as on the lane.
  const nudge = (k, name) => `
    <span class="nudge">${name}
      <button type="button" class="step" data-nudge="${k}" data-d="${hand === 'L' ? -1 : 1}" aria-label="${name} left">${icon('chevL', 18)}</button>
      <input id="${k}Val" class="board-input" type="number" inputmode="numeric" min="1" max="39" step="1" value="${d[k]}" aria-label="${name} board">
      <button type="button" class="step" data-nudge="${k}" data-d="${hand === 'L' ? 1 : -1}" aria-label="${name} right">${icon('chevR', 18)}</button>
    </span>`;
  // Tonight's house balls, offered in Which ball next to your own.
  const house = level === 'all' && ballChoices(d).length ? houseChoices(session, fresh) : [];
  const gameNo = session.games.indexOf(game) + 1;
  const { total } = scoreGame(game.frames);
  // How-to hints show for your first few games, then make room for the pins and lane.
  const isNew = db.sessions.reduce((n, s) => n + s.games.filter((g) => g.done && g.typed == null).length, 0) < HINT_GAMES;
  const focused = focusSelector(root);
  // On a pair of lanes: which lane this frame is on, or a question until the game says.
  const pair = editing ? null : pairLanes(session.lane);
  const laneNow = pair && laneOfFrame(session, game, target.frame);
  const laneRow = !pair ? '' : laneNow
    ? `<p class="lane-now" id="laneNow"><span>Now on <b>lane ${esc(laneNow)}</b></span>${
      pair.filter((l) => l !== laneNow).map((l) => `<button type="button" class="link" data-act="laneHere" data-lane="${esc(l)}">On ${esc(l)} instead</button>`).join('')}</p>`
    : `<div class="lane-now" id="laneNow"><span>Which lane are you on?</span><div class="seg">${
      pair.map((l) => `<button type="button" class="chip" data-act="laneHere" data-lane="${esc(l)}" aria-label="Lane ${esc(l)}">${esc(l)}</button>`).join('')}</div></div>`;

  root.innerHTML = `
    ${topbar({
      back: finished ? summaryHash : `#/session/${sid}`,
      title: `Game ${gameNo}`,
      sub: `${esc(session.center || 'Bowling')}${session.lane ? ` · ${esc(laneLabel(session.lane))}` : ''}`,
      right: `<a class="tb-action coach-link" href="#/coach" aria-label="Coach">${icon('coach', 20)}</a><div class="bigscore" aria-label="Score"><span>Score</span>${total}</div>`,
    })}
    <div class="page game">
      <div class="sb-wrap">${scoreboardHTML(fix ? game.frames.map((s, f) => (f === fix.frame ? fix.shots : s)) : game.frames, { current: pos, selected: fix ? null : editing })}</div>

      <div class="shot-head">
        <h2>${editing ? 'Editing · ' : ''}Frame ${target.frame + 1} · Ball ${target.shot + 1}</h2>
        <span class="pill">${fresh ? 'Full rack' : `${plural(available.length, 'pin')} to pick up`}</span>
      </div>
      ${editing ? '' : `
      <details class="log-line" id="logLevel"${logOpen ? ' open' : ''}>
        <summary><span>What to log: <b>${logLabel(level)}</b></span><span class="link log-change" aria-hidden="true"></span></summary>
        <div class="seg full log-chips" role="group" aria-label="What to log">${logChips(level)}</div>
        <p class="hint">For this ball and the next ones. ${infoButton('log')}</p>
      </details>`}
      ${laneRow}
      ${fix ? `
        <p class="hint review-info" id="fixInfo">With that change, frame ${fix.frame + 1} needs ball ${target.shot + 1}. Tap ${byCount ? 'how many pins it knocked down' : 'the pins it left'} and save to finish the fix, or Cancel to keep the game as it was.</p>` : ''}
      ${reviewing && !fix ? `
        <p class="hint review-info" id="reviewInfo">Adding details after the game · ${plural(left, 'ball')} without feet or arrow left${d.copiedFrom
          ? `. ${d.copiedFrom.what} copied from frame ${d.copiedFrom.frame + 1}, ball ${d.copiedFrom.index + 1}: change ${d.copiedFrom.what.includes(' and ') ? 'them' : 'it'} if this ball was different.`
          : '.'}</p>` : ''}
      ${session.notes ? `<p class="focus" id="focus">${icon('flag', 16)}<span>Working on: ${esc(session.notes)}</span></p>` : ''}
      ${level === 'pins' && aim ? aimHTML(aim) : ''}

      <section class="card" id="pinsCard">
        <div class="card-h">
          <h3>${byCount ? 'Pins knocked down' : 'Pins left standing'}</h3>
          ${byCount ? (countOnly ? '' : '<button type="button" class="link" data-act="bypins" id="byPins">Tap the pins instead</button>')
            // After a count, "all still up" can't be tapped in one go: which pins isn't known.
            : seenAfterCount ? '' : `<button type="button" class="link" data-act="allup" id="allUp">${d.standing.size ? 'Clear' : 'All still up'}</button>`}
        </div>
        ${byCount ? countPad() : '<div id="pins"></div>'}
        ${missRow ? `
        <div class="miss-row" id="missRow"${pinsLeft() ? '' : ' hidden'}>
          <span>Missed?</span>
          <div class="seg">${[[TAG.missedLeft, `${icon('chevL', 18)} Left`], [TAG.missedRight, `Right ${icon('chevR', 18)}`]].map(([t, label]) =>
            `<button type="button" class="chip${d.tags.includes(t) ? ' on' : ''}" data-tag="${esc(t)}" aria-pressed="${d.tags.includes(t)}" aria-label="${esc(t)}">${label}</button>`).join('')}</div>
        </div>` : ''}
        ${byCount
          ? `${tapSaves ? '<p class="hint center" id="countHint">One tap saves the ball. Undo takes it back.</p>'
               : editing && !fix ? '<p class="hint center">Fix the count if it\'s wrong: the score updates when you save.</p>' : ''}`
          : `${seenAfterCount ? `<p class="hint center" id="seenWhy">The ball before was entered by its count: tap the pins standing now (${available.length} at most).</p>`
              : editing && !fix ? '<p class="hint center">Fix the pins if they\'re wrong: the score updates when you save.</p>'
              : isNew && !editing ? '<p class="hint center">Tap the pins still standing. Nothing tapped = all knocked down.</p>' : ''}
             <p class="hint center"><button type="button" class="link" data-act="bycount" id="byCount">Not sure which pins? Enter the count</button></p>`}
      </section>

      ${pinsOnly ? '' : `
      <section class="card" id="lineCard">
        <div class="card-h"><h3>Your line</h3>${compact
          ? '<button type="button" class="link" data-act="line">Change</button>'
          : last
          ? '<button type="button" class="link" data-act="repeat">Same as last ball</button>'
          : '<small>Tap or slide on the lane</small>'}</div>
        ${compact ? `
          <div class="line-row" id="lineRow">${nudge('feet', 'Feet')}${nudge('target', 'Arrow')}${level === 'all' && d.breakpoint != null
            ? `<span class="nudge">Breakpoint <b>${d.breakpoint}</b></span>` : ''}</div>
          ${aim ? aimRow() : ''}`
          : `${aim ? aimHTML(aim, { use: true }) : ''}<div id="lane"></div>`}
      </section>`}
      ${level === 'all' ? `
      <details class="card more" id="more" ${moreOpen ? 'open' : ''}>
        <summary>More details <small id="moreSub">${moreSub(d, house)}</small></summary>
        <div id="moreBody">${moreHTML(d, fresh, house)}</div>
      </details>` : ''}

    </div>
    <div class="actionbar">
      ${reviewing && !fix
        ? `<button type="button" class="btn" data-act="skip">Skip</button>
           <button type="button" class="btn primary" data-act="saveNext">${left > 1 ? 'Save · next ball' : 'Save · done'}</button>`
        : editing
        ? `<button type="button" class="btn" data-act="cancel">Cancel</button>
           <button type="button" class="btn primary" data-act="saveEdit">Save changes</button>`
        : tapSaves
        ? `<button type="button" class="btn" data-act="undo">${icon('undo', 20)} Undo</button>`
        : `<button type="button" class="btn" data-act="undo">${icon('undo', 20)} Undo</button>
           <button type="button" class="btn primary" data-act="save" id="saveBtn"></button>`}
    </div>`;
  // The screen was drawn again: the keyboard stays on the control that was used.
  if (focused) root.querySelector(focused)?.focus({ preventScroll: true });

  const saveBtn = root.querySelector('#saveBtn');
  function updateSaveLabel() {
    if (!saveBtn) return;
    const down = available.length - pinsLeft();
    // More pins tapped than the ball before left: nothing to save yet.
    saveBtn.disabled = tooMany();
    if (tooMany()) saveBtn.textContent = tooManyText;
    else if (pinsLeft() === 0) saveBtn.textContent = fresh ? 'Save · Strike! X' : 'Save · Spare! /';
    else if (down === 0) saveBtn.textContent = 'Save · 0 pins';
    else saveBtn.textContent = `Save · ${plural(down, 'pin')}`;
  }

  const syncTags = () => root.querySelectorAll('[data-tag]').forEach((b) => {
    b.classList.toggle('on', d.tags.includes(b.dataset.tag));
    b.setAttribute('aria-pressed', String(d.tags.includes(b.dataset.tag)));
  });
  // The Missed row shows once a pin stays up; a spare made after all drops the direction.
  const missEl = root.querySelector('#missRow');
  const allUp = root.querySelector('#allUp');
  // The pins tapped, or the count picked, changed.
  function pinsChanged() {
    updateSaveLabel();
    if (allUp) allUp.textContent = d.standing.size ? 'Clear' : 'All still up';
    root.querySelectorAll('#countPad [data-count]').forEach((b) => {
      const on = Number(b.dataset.count) === d.down;
      b.classList.toggle('on', on);
      b.setAttribute('aria-pressed', String(on));
    });
    if (!missEl) return;
    missEl.hidden = pinsLeft() === 0;
    if (missEl.hidden && d.tags.some(isMissed)) {
      d.tags = d.tags.filter((t) => !isMissed(t));
      syncTags();
    }
  }

  const pins = byCount ? null : mountPins(root.querySelector('#pins'), {
    available: candidates,
    standing: d.standing,
    onChange: pinsChanged,
  });
  // The pins seen after this ball were standing after the one before it too: that ball,
  // entered by its count, takes them as its own (scoring.js withSeen).
  const tellBallBefore = (list, shot) => {
    if (seenAfterCount) list[target.shot - 1] = withSeen(list[target.shot - 1], shot.standing, candidates);
  };
  // A ball goes into the game: the next one is asked for, or the game is over.
  const commit = () => {
    if (tooMany()) {
      toast(`${tooManyText} after the ball before: tap fewer pins.`);
      return;
    }
    const cleared = pinsLeft() === 0;
    const shot = toShot();
    tellBallBefore(game.frames[target.frame], shot);
    game.frames[target.frame].push(shot);
    refreshScore(game);
    if (undone[undone.length - 1]?.key === d.key) undone.pop();
    draft = null;
    if (cleared) {
      celebrate(fresh ? 'strike' : 'spare');
      buzz(fresh ? [20, 40, 20] : 18);
    } else {
      buzz(10);
    }
    if (!nextShot(game.frames)) {
      game.done = true;
      stampReachedGoals(session, game);
      save();
      toast(`Game over: ${game.score}`);
      go(`#/summary/${sid}/${gid}`, { replace: true });
      return;
    }
    save();
    draw(root, sid, gid);
    window.scrollTo({ top: 0 });
  };
  const lane = pinsOnly || compact ? null : mountLane(root.querySelector('#lane'), { hand, value: d, breakpoint: level === 'all' });
  updateSaveLabel();

  if (level === 'all') {
    root.querySelector('#more').addEventListener('toggle', (e) => { moreOpen = e.target.open; });
    root.querySelector('#speed').addEventListener('input', (e) => {
      // Outside the box's range it isn't a ball speed: saved data wouldn't keep it either.
      const v = Number(e.target.value);
      d.speed = e.target.value.trim() && v > 0 && v <= Number(e.target.max) ? fromSpeedUnit(v, db.settings.speedUnit) : null;
    });
    root.querySelector('#note').addEventListener('input', (e) => { d.note = e.target.value; });
  }
  root.querySelector('#logLevel')?.addEventListener('toggle', (e) => { logOpen = e.target.open; });

  // The boxes in the line row: a board typed in counts as you type. Leaving a box that doesn't
  // hold a board (1 to 39) puts the board back; the lane, under Change, can clear one.
  if (compact) {
    for (const k of ['feet', 'target']) {
      const box = root.querySelector(`#${k}Val`);
      box.addEventListener('input', () => {
        const n = boardOf(box.value);
        if (n == null || n === d[k]) return;
        d[k] = n;
        if (aim) root.querySelector('#aim').outerHTML = aimRow();
      });
      box.addEventListener('change', () => { box.value = d[k]; });
      box.addEventListener('keydown', (e) => { if (e.key === 'Enter') box.blur(); });
    }
  }

  // Back to the summary when filling in a finished game; replacing this screen in the history
  // so the phone's Back button doesn't return to it.
  const toSummary = (message) => {
    editing = null;
    reviewing = false;
    draft = null;
    if (message) toast(message);
    go(summaryHash, { replace: true });
  };
  // Review: on to the next ball without feet or arrow, or back to the summary after the last.
  const nextBall = () => {
    const [next] = ballsWithoutLine(game, { frame: target.frame, shot: target.shot + 1 });
    if (!next) {
      const still = ballsWithoutLine(game).length;
      toSummary(still ? `Done. ${plural(still, 'ball')} you skipped still ${still === 1 ? 'has' : 'have'} no feet or arrow.` : 'Done. Every ball has its feet and arrow now.');
      return;
    }
    editing = { gid, ...next };
    draft = null;
    draw(root, sid, gid);
    window.scrollTo({ top: 0 });
  };

  root.onclick = (e) => {
    if (e.target.closest('.tb-back')) fixing = null;
    if (finished && e.target.closest('.tb-back')) {
      e.preventDefault();
      toSummary();
      return;
    }
    const el = e.target.closest('button');
    if (!el) return;

    if (el.dataset.hit) {
      d.hit = d.hit === el.dataset.hit ? null : el.dataset.hit;
      root.querySelectorAll('[data-hit]').forEach((b) => {
        b.classList.toggle('on', b.dataset.hit === d.hit);
        b.setAttribute('aria-pressed', String(b.dataset.hit === d.hit));
      });
      root.querySelector('#hitDesc').textContent = hitHint(d.hit).desc;
      root.querySelector('#hitMore span').textContent = hitHint(d.hit).more;
      return;
    }
    if (el.dataset.ballId || el.dataset.house) {
      // One of your balls, or tonight's house ball; tap the picked one again to leave it unsaid.
      if (el.dataset.ballId) {
        const ball = ballById(db.balls, el.dataset.ballId);
        if (d.ball === ball.id) Object.assign(d, { ball: null, spareBall: null });
        else Object.assign(d, { ball: ball.id, spareBall: ball.role === 'spare' });
      } else {
        const spare = el.dataset.house === 'spare';
        Object.assign(d, { ball: null, spareBall: d.ball == null && d.spareBall === spare ? null : spare });
      }
      root.querySelectorAll('[data-ball-id], [data-house]').forEach((b) => {
        const on = b.dataset.ballId ? b.dataset.ballId === d.ball : houseOn(d, { spare: b.dataset.house === 'spare' });
        b.classList.toggle('on', on);
        b.setAttribute('aria-pressed', String(on));
      });
      root.querySelector('#moreSub').innerHTML = moreSub(d, house);
      return;
    }
    if (el.dataset.ball) {
      // Tap the picked one again to leave it unsaid.
      const spare = el.dataset.ball === 'spare';
      d.spareBall = d.spareBall === spare ? null : spare;
      root.querySelectorAll('[data-ball]').forEach((b) => {
        const on = d.spareBall === (b.dataset.ball === 'spare');
        b.classList.toggle('on', on);
        b.setAttribute('aria-pressed', String(on));
      });
      root.querySelector('#moreSub').innerHTML = moreSub(d, house);
      return;
    }
    if (el.dataset.tag) {
      const t = el.dataset.tag;
      // A ball can't miss both ways. The same tag can show twice (Missed row and More details).
      const other = { [TAG.missedLeft]: TAG.missedRight, [TAG.missedRight]: TAG.missedLeft }[t];
      d.tags = d.tags.includes(t) ? d.tags.filter((x) => x !== t) : [...d.tags.filter((x) => x !== other), t];
      syncTags();
      return;
    }
    if (el.dataset.count !== undefined) {
      // The keypad: with Frame scores the tap saves the ball; otherwise it picks the count
      // and Save takes it with the rest.
      if (tapSaves && !once()) return;
      d.down = Number(el.dataset.count);
      if (tapSaves) commit();
      else {
        pinsChanged();
        buzz();
      }
      return;
    }
    if (el.dataset.nudge) {
      const k = el.dataset.nudge;
      d[k] = Math.min(39, Math.max(1, d[k] + Number(el.dataset.d)));
      root.querySelector(`#${k}Val`).value = d[k];
      if (aim) root.querySelector('#aim').outerHTML = aimRow();
      buzz();
      return;
    }
    if (el.dataset.log) {
      if (el.dataset.log === db.settings.log) return;
      db.settings.log = el.dataset.log;
      save();
      toast(`What to log: ${logLabel(db.settings.log)}`);
      // This ball is drawn again, keeping what the new choice still shows (relevel), with the
      // What to log line folded back up.
      logOpen = false;
      draw(root, sid, gid);
      root.querySelector('#logLevel summary')?.focus({ preventScroll: true });
      return;
    }
    if (el.dataset.f !== undefined) {
      // The ball being entered waits until you're back (one taken back with Undo, in its place there).
      if (!editing) {
        const top = undone[undone.length - 1];
        if (top?.key === d.key) top.shot = toShot();
        else stash = { key: d.key, draft: d };
      }
      editing = { gid, frame: Number(el.dataset.f), shot: Number(el.dataset.s) };
      draw(root, sid, gid);
      window.scrollTo({ top: 0 });
      return;
    }

    const act = el.dataset.act;
    if (['save', 'undo', 'saveEdit', 'saveNext'].includes(act) && !once()) return;

    switch (act) {
      case 'laneHere': {
        // This frame is on that lane: frames 1, 3, 5, 7, 9 are on the lane the game started on.
        const here = el.dataset.lane;
        game.startLane = target.frame % 2 === 0 ? here : pair.find((l) => l !== here);
        save();
        draw(root, sid, gid);
        break;
      }
      case 'aim':
        d.feet = aim.feet;
        d.target = aim.target;
        if (lane) lane.refresh();
        else draw(root, sid, gid);
        break;
      case 'line':
        d.lineOpen = true;
        draw(root, sid, gid);
        break;
      case 'repeat':
        // Copy what the last ball of this kind recorded; keep anything it left blank. The
        // breakpoint and speed only when they're on screen, so nothing unseen is saved.
        if (last.feet != null) d.feet = last.feet;
        if (last.target != null) d.target = last.target;
        if (level === 'all') {
          if (last.breakpoint != null) d.breakpoint = last.breakpoint;
          if (last.speed != null) {
            d.speed = last.speed;
            root.querySelector('#speed').value = speedValue(last.speed);
          }
        }
        lane.refresh();
        break;
      case 'allup':
        // All still up, or Clear (all knocked down) once some pins are tapped.
        if (d.standing.size) d.standing.clear();
        else available.forEach((p) => d.standing.add(p));
        pins.refresh();
        pinsChanged();
        break;
      case 'save':
        commit();
        break;
      case 'bycount':
        // Not sure which pins: the count instead, starting from what's tapped so far.
        d.byCount = true;
        d.down = available.length - d.standing.size;
        draw(root, sid, gid);
        break;
      case 'bypins':
        // Back to the pins, to tap the ones that stayed up.
        d.byCount = false;
        d.down = null;
        d.standing.clear();
        draw(root, sid, gid);
        break;
      case 'undo': {
        let f = target.frame;
        while (f >= 0 && game.frames[f].length === 0) f--;
        if (f < 0) {
          toast('Nothing to undo yet');
          return;
        }
        // Keep what was typed for the current ball, so undoing further back loses nothing: a
        // ball taken back earlier stays in its place, a new one waits until you're back at it.
        const top = undone[undone.length - 1];
        if (top?.key === d.key) top.shot = toShot();
        else stash = { key: d.key, draft: d };
        const removed = game.frames[f].pop();
        refreshScore(game);
        save();
        undone.push({ key: `${gid}:${f}:${game.frames[f].length}:new`, shot: removed });
        draft = null;
        toast(`Removed frame ${f + 1}, ball ${game.frames[f].length + 1}. Re-enter it below.`);
        draw(root, sid, gid);
        break;
      }
      case 'saveEdit':
      case 'saveNext': {
        const f = target.frame;
        const original = fix ? fix.original : game.frames[f];
        if (tooMany()) {
          toast(`${tooManyText} after the ball before: tap fewer pins.`);
          return;
        }
        const updated = toShot();
        const changed = fix ? [...fix.shots, updated] : original.map((s, i) => (i === target.shot ? updated : s));
        tellBallBefore(changed, updated);
        // The other way round: a ball changed by its count keeps the ball after it when that
        // one's pins were seen and still fit, by taking them as its stand-ins.
        const following = changed[target.shot + 1];
        if (byCount && updated.unknown && following && !following.unknown && following.standing.length
          && following.standing.length <= updated.standing.length && following.standing.every((p) => available.includes(p))) {
          changed[target.shot] = withSeen(updated, following.standing, available);
        }
        // A ball the fix asked for is new, so only a first change is checked against the frame as it was.
        const { shots: repaired } = repairFrame(f, changed, fix ? null : original);
        // The frame now needs another ball (and it isn't the frame being bowled): ask for it first.
        if (!frameDone(f, repaired) && f !== pos?.frame) {
          fixing = { gid, frame: f, shots: repaired, original };
          draft = null;
          draw(root, sid, gid);
          window.scrollTo({ top: 0 });
          return;
        }
        const before = game.score;
        const after = scoreGame(game.frames.map((s, i) => (i === f ? repaired : s))).total;
        const fewer = original.length - repaired.length;
        // Ask before a finished game's score changes, and before a ball goes, during the game too.
        if ((finished && after !== before) || fewer > 0) {
          const what = [
            after !== before && `Your score goes from ${before} to ${after}.`,
            fewer > 0 && `Frame ${f + 1} keeps ${plural(repaired.length, 'ball')} instead of ${original.length}: the ball that goes takes its feet, arrow and notes with it.`,
          ].filter(Boolean).join(' ');
          if (!confirm(`Save this fix? ${what}`)) return;
        }
        const pinsFixed = repaired.length !== original.length || repaired.some((s, i) => s.standing.join() !== original[i].standing.join());
        game.frames[f] = repaired;
        fixing = null;
        refreshScore(game);
        // Goals follow the new pins. Adding feet or a note changes none of them, and working
        // them out again could drop a goal this game reached a while ago.
        if (finished && pinsFixed) {
          unstampGoals(game);
          stampReachedGoals(session, game);
        }
        save();
        if (after !== before) toast(`Saved. Score ${before} → ${after}`);
        if (act === 'saveNext' || reviewing) {
          nextBall();
          return;
        }
        if (finished) {
          toSummary(after === before ? 'Saved' : '');
          return;
        }
        editing = null;
        draft = null;
        if (after === before) toast('Saved');
        draw(root, sid, gid);
        break;
      }
      case 'skip':
        nextBall();
        break;
      case 'cancel':
        // A fix opened while adding details: back to that ball, and on with the rest.
        if (fix && reviewing) {
          fixing = null;
          draft = null;
          draw(root, sid, gid);
          break;
        }
        fixing = null;
        if (finished) {
          toSummary();
          return;
        }
        editing = null;
        draft = null;
        draw(root, sid, gid);
        break;
    }
  };
}

// Used by the summary screen's Undo: reopen a finished game at its last ball. Goals it
// reached are taken back until it's finished again.
export function reopenLastBall(game) {
  for (let f = 9; f >= 0; f--) {
    if (game.frames[f].length) {
      const removed = game.frames[f].pop();
      game.done = false;
      unstampGoals(game);
      refreshScore(game);
      save();
      undone = [{ key: `${game.id}:${f}:${game.frames[f].length}:new`, shot: removed }];
      draft = null;
      stash = null;
      return;
    }
  }
}
