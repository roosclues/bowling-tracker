// Session setup form and session detail (games, how the session went, tips, feet moves, the two
// lanes of a pair, your note on the lane). The form shows your lane notes as you type the center
// and lane, offers your balls and a house ball as chips, and the Rule of 31 for a pattern's length.

import { db, save, findSession, findGame, newGame, requestPersist, unstampGoals, sortSessions, moveGame, addSession } from '../storage.js';
import { computeStats, seriesOf, sessionMoves, MOVE_MIN, spareAimFor, laneSplit } from '../stats.js';
import { leagueStanding, LEAGUE_MIN_GAMES } from '../league.js';
import { tips } from '../tips.js';
import { infoButton, ruleOf31 } from '../terms.js';
import { topbar, icon, tipsHTML, logChips, kvRow } from '../ui.js';
import { esc, todayISO, fmtDate, go, toast, avg, fmtPct, plural, pct } from '../util.js';
import { showStatsFor } from './stats.js';
import { showLanes, laneNoteRow, laneBoxHTML, mountLanePair } from './lanes.js';
import { notesFor, alleyNote, noteSummary, laneWarning, hasAvoid, fmtLanes, laneLabel, pairLanes } from '../lanenotes.js';
import { activeBalls, ballByName, ballLabel, houseLabel, houseWeight, lastHouseWeight, HOUSE_MIN, HOUSE_MAX } from '../balls.js';
import { OIL_MIN, OIL_MAX } from '../normalize.js';

const OILS = ['Unknown', 'House shot', 'Sport / league pattern', 'Dry lanes', 'Oily lanes'];

// A pattern length typed in the form: whole feet in range, else null.
const oilFeet = (v) => {
  const n = Number(v);
  return String(v).trim() && Number.isInteger(n) && n >= OIL_MIN && n <= OIL_MAX ? n : null;
};
const oilHintText = (v) => {
  if (!String(v).trim()) return '';
  const ft = oilFeet(v);
  return ft == null ? `Pattern lengths are ${OIL_MIN} to ${OIL_MAX} feet.` : `Rule of 31: aim for your ball to turn near board ${ruleOf31(ft)} (${ft} − 31).`;
};

// Which of your balls a new session starts with: last time's, if it's still one of yours or was
// a house ball, else your only ball of that kind. '' when that isn't clear.
function startBall(name, list) {
  const known = name && ballByName(list, name);
  if (known) return ballLabel(known, db.balls);
  if (houseWeight(name)) return name;
  return list.length === 1 ? ballLabel(list[0], db.balls) : '';
}

// A ball name that's a house ball (not one of yours named like one).
const isHouse = (name) => !!houseWeight(name) && !ballByName(db.balls, name);

// One chip per ball name, then House ball; the picked one is on. Tap it again to pick none.
const ballChips = (names, picked, house, kind) => [
  ...names.map((n) => {
    const on = !house && n === picked;
    return `<button type="button" class="chip${on ? ' on' : ''}" data-${kind}-pick="${esc(n)}" aria-pressed="${on}">${esc(n)}</button>`;
  }),
  `<button type="button" class="chip${house ? ' on' : ''}" data-${kind}-house aria-pressed="${house}">House ball</button>`,
].join('');

// Under the chips while House ball is picked: its weight, from the session or your last house ball.
// No min or max on the box: the browser would refuse the form without saying why while More
// details is folded. Saving checks the weight instead.
const houseWeightBox = (kind, name, house) => {
  const known = isHouse(name) ? houseWeight(name).weight : lastHouseWeight(db.sessions);
  return `
          <div class="house-weight" id="${kind}HouseRow"${house ? '' : ' hidden'}>
            <label for="${kind}HouseWeight">House ball weight (lb)</label>
            <input id="${kind}HouseWeight" type="number" inputmode="numeric" placeholder="e.g. 12" value="${known ?? ''}">
          </div>`;
};

// Under the form's What to log choices: what the picked one asks for.
const logHint = (level) => ({
  frames: 'Each ball by how many pins it knocked down (X, 9, /), one tap a ball. Your score, strikes and spares count; which pins you leave isn\'t recorded. You can switch during the game.',
}[level] ?? 'Your score and spares always count. Feet and arrow carry over from ball to ball, so you only change them when you move. You can switch during the game.');

function distinct(field) {
  const seen = new Set();
  for (let i = db.sessions.length - 1; i >= 0; i--) {
    const v = db.sessions[i][field];
    if (v) seen.add(v);
  }
  return [...seen];
}

// Starts a session with its first game and opens that game. Used by the form and by Home's
// one-tap "Bowl at …", which repeats the last center, ball and oil.
export function startSession(fields) {
  const league = db.settings.league.on && !!fields.league;
  db.settings.last = {
    center: fields.center, ball: fields.ball, spareBallName: fields.spareBallName ?? '', oil: fields.oil, oilLength: fields.oilLength ?? null, league,
  };
  const session = addSession({ ...fields, league }, [newGame()]);
  save();
  requestPersist();
  go(`#/game/${session.id}/${session.games[0].id}`);
}

// A new session shows only center, lane and what to log; the rest keeps last time's values
// under "More details". Editing a session opens everything.
export function renderForm(root, sid) {
  const existing = sid ? findSession(sid) : null;
  const last = db.settings.last || {};
  const strikeBalls = activeBalls(db.balls, 'strike');
  const spareBalls = activeBalls(db.balls, 'spare');
  const s = existing ?? {
    date: todayISO(), center: last.center ?? '', lane: '', notes: '', league: !!last.league,
    ball: strikeBalls.length ? startBall(last.ball, strikeBalls) : last.ball ?? '',
    spareBallName: startBall(last.spareBallName, spareBalls),
    oil: last.oil || 'Unknown', oilLength: last.oilLength ?? null,
  };
  let level = db.settings.log;
  const leagueOn = db.settings.league.on;
  // With your balls saved, the ball is picked from chips, House ball (with its weight) among them.
  // A session that names a ball that isn't one of them (typed before, or retired since) keeps it
  // as a chip of its own. Two balls of the same name show their weights: "Phaze II (15 lb)".
  // The spare ball is offered whenever the ball is, since a house ball is a common spare ball.
  const ballChipsOn = strikeBalls.length > 0;
  const spareChipsOn = ballChipsOn || spareBalls.length > 0;
  const withName = (list, name) => [...list.map((b) => ballLabel(b, db.balls)), ...(name && !ballByName(list, name) && !isHouse(name) ? [name] : [])];
  const strikeNames = ballChipsOn ? withName(strikeBalls, s.ball) : [];
  const spareNames = spareChipsOn ? withName(spareBalls, s.spareBallName) : [];
  // What each field has picked: a chip's name, or the house ball (its weight is in its box).
  const picks = {
    ball: { name: isHouse(s.ball) ? '' : s.ball, house: ballChipsOn && isHouse(s.ball) },
    spare: { name: isHouse(s.spareBallName) ? '' : s.spareBallName ?? '', house: spareChipsOn && isHouse(s.spareBallName) },
  };
  // The name a field saves: the chip picked, or the house ball with the weight typed (null when
  // that isn't a ball weight).
  const pickedName = (kind) => {
    const p = picks[kind];
    if (!p.house) return p.name;
    const v = root.querySelector(`#${kind}HouseWeight`).value.trim();
    const w = Number(v);
    if (!v) return houseLabel(null);
    return Number.isInteger(w) && w >= HOUSE_MIN && w <= HOUSE_MAX ? houseLabel(w) : null;
  };
  const moreSub = () => {
    const ball = ballChipsOn ? pickedName('ball') ?? houseLabel(null) : s.ball;
    return [ball && esc(ball), 'date, ball, oil, notes'].filter(Boolean).join(' · ');
  };

  root.innerHTML = `
    ${topbar({ back: existing ? `#/session/${existing.id}` : '#/', title: existing ? 'Edit session' : 'New session' })}
    <form class="page form" id="sessionForm" autocomplete="off">
      <div class="card">
      ${leagueOn ? `
      <label class="switch-row" id="leagueRow">
        <span><span class="sw-label">League night</span><span class="hint">Counts toward your league average and handicap.</span></span>
        <input type="checkbox" class="switch" name="league" id="leagueNight"${s.league ? ' checked' : ''}>
      </label>` : ''}
      <div class="field">
        <label for="center">Bowling center</label>
        <input id="center" name="center" list="centers" placeholder="e.g. Strike Zone Lanes" value="${esc(s.center)}">
        <datalist id="centers">${distinct('center').map((c) => `<option value="${esc(c)}">`).join('')}</datalist>
      </div>
      <div class="field">
        <label for="lane">Lane number ${infoButton('lanePair')}</label>
        ${laneBoxHTML({ id: 'lane', name: 'lane', value: s.lane })}
        <p class="hint lane-hint" id="laneHint" aria-live="polite" hidden></p>
      </div>
      ${existing ? '' : `
      <div class="field">
        <label>What to log ${infoButton('log')}</label>
        <div class="seg full log-chips" id="logLevel" role="group" aria-label="What to log">${logChips(level)}</div>
        <p class="hint" id="logHint">${logHint(level)}</p>
      </div>`}
      </div>
      <details class="card more" id="sessionMore"${existing ? ' open' : ''}>
        <summary>More details <small id="moreSub"></small></summary>
        <div class="field">
          <label for="date">Date</label>
          <input id="date" name="date" type="date" value="${esc(s.date)}">
          ${existing && existing.games.length > 1 ? `<p class="hint" id="dateHint">This moves all ${existing.games.length} games. Only one on the wrong date? Open that game and tap Move to another date.</p>` : ''}
        </div>
        ${ballChipsOn ? `
        <div class="field">
          <label id="ballLabel">Ball</label>
          <div class="seg wrap ball-picks" id="ballPick" role="group" aria-labelledby="ballLabel">${ballChips(strikeNames, picks.ball.name, picks.ball.house, 'ball')}</div>
          ${houseWeightBox('ball', s.ball, picks.ball.house)}
        </div>` : `
        <div class="field">
          <label for="ball">Ball</label>
          <input id="ball" name="ball" list="balls" placeholder="e.g. House ball 12 lb" value="${esc(s.ball)}">
          <datalist id="balls">${distinct('ball').map((c) => `<option value="${esc(c)}">`).join('')}</datalist>
          <p class="hint">Save the balls you own in Settings → My balls to pick them here with one tap.</p>
        </div>`}
        ${spareChipsOn ? `
        <div class="field">
          <label id="spareLabel">Spare ball</label>
          <div class="seg wrap ball-picks" id="sparePick" role="group" aria-labelledby="spareLabel">${ballChips(spareNames, picks.spare.name, picks.spare.house, 'spare')}</div>
          ${houseWeightBox('spare', s.spareBallName, picks.spare.house)}
        </div>` : ''}
        <div class="field">
          <label for="oil">Oil pattern ${infoButton('oil')}</label>
          <select id="oil" name="oil">${OILS.map((o) => `<option${o === s.oil ? ' selected' : ''}>${o}</option>`).join('')}</select>
        </div>
        <div class="field" id="oilLengthField"${s.oil === 'Unknown' ? ' hidden' : ''}>
          <label for="oilLength">Pattern length, in feet ${infoButton('ruleOf31')}</label>
          <input id="oilLength" name="oilLength" type="number" inputmode="numeric" min="${OIL_MIN}" max="${OIL_MAX}" placeholder="e.g. 42 (optional)" value="${s.oilLength ?? ''}">
          <p class="hint" id="oilHint" aria-live="polite"${oilHintText(s.oilLength ?? '') ? '' : ' hidden'}>${oilHintText(s.oilLength ?? '')}</p>
        </div>
        <div class="field">
          <label for="notes">Notes</label>
          <textarea id="notes" name="notes" rows="2" placeholder="How you felt, what you're working on…">${esc(s.notes)}</textarea>
        </div>
      </details>
      <button class="btn primary block big" type="submit">${existing ? `${icon('check')} Save` : `${icon('ball')} Start bowling`}</button>
    </form>`;

  // Your note on the lane you type, or the lanes you marked at the center: while you're at
  // the desk you can still ask for another lane.
  const centerInput = root.querySelector('#center');
  const laneInput = root.querySelector('#lane');
  const hint = root.querySelector('#laneHint');
  const showLaneHint = () => {
    const center = centerInput.value;
    const notes = notesFor(db.laneNotes, center, laneInput.value);
    const alleyAvoid = alleyNote(db.laneNotes, center)?.verdict === 'avoid';
    hint.innerHTML = notes.length
      ? [alleyAvoid && 'Avoid this alley', ...notes.map((n) => `Your note on ${esc(laneLabel(n.lane).toLowerCase())}: ${noteSummary(n)}`)].filter(Boolean).join('<br>')
      : laneWarning(db.laneNotes, center);
    hint.classList.toggle('warn', notes.length ? alleyAvoid || notes.some((n) => n.verdict === 'avoid') : hasAvoid(db.laneNotes, center));
    hint.hidden = !hint.innerHTML;
  };
  centerInput.addEventListener('input', showLaneHint);
  laneInput.addEventListener('input', showLaneHint);
  mountLanePair(laneInput, showLaneHint);
  showLaneHint();

  // The pattern length shows once a pattern is picked; its hint follows what's typed.
  const oilSelect = root.querySelector('#oil');
  const oilLength = root.querySelector('#oilLength');
  const oilHint = root.querySelector('#oilHint');
  oilSelect.addEventListener('change', () => { root.querySelector('#oilLengthField').hidden = oilSelect.value === 'Unknown'; });
  oilLength.addEventListener('input', () => {
    oilHint.textContent = oilHintText(oilLength.value);
    oilHint.hidden = !oilHint.textContent;
  });

  // Ball chips: one pick at a time, tap the picked one again for none. House ball shows its
  // weight box; an empty box is asked for right away.
  root.querySelector('#moreSub').innerHTML = moreSub();
  for (const kind of ['ball', 'spare']) {
    const box = root.querySelector(`#${kind}Pick`);
    if (!box) continue;
    const weight = root.querySelector(`#${kind}HouseWeight`);
    box.addEventListener('click', (e) => {
      const b = e.target.closest('.chip');
      if (!b) return;
      const p = picks[kind];
      if (b.hasAttribute(`data-${kind}-house`)) {
        p.house = !p.house;
        p.name = '';
      } else {
        const name = b.getAttribute(`data-${kind}-pick`);
        p.name = p.name === name ? '' : name;
        p.house = false;
      }
      box.querySelectorAll('.chip').forEach((c) => {
        const on = c.hasAttribute(`data-${kind}-house`) ? p.house : c.getAttribute(`data-${kind}-pick`) === p.name;
        c.classList.toggle('on', on);
        c.setAttribute('aria-pressed', String(on));
      });
      root.querySelector(`#${kind}HouseRow`).hidden = !p.house;
      if (p.house && !weight.value) weight.focus();
      root.querySelector('#moreSub').innerHTML = moreSub();
    });
    weight.addEventListener('input', () => { root.querySelector('#moreSub').innerHTML = moreSub(); });
  }

  root.querySelector('#logLevel')?.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-log]');
    if (!btn) return;
    level = btn.dataset.log;
    e.currentTarget.innerHTML = logChips(level);
    root.querySelector('#logHint').textContent = logHint(level);
  });

  root.querySelector('#sessionForm').addEventListener('submit', (e) => {
    e.preventDefault();
    const f = Object.fromEntries(new FormData(e.target));
    // A house ball's weight that isn't one: More details opens on it.
    const badWeight = ['ball', 'spare'].find((kind) => picks[kind].house && pickedName(kind) == null);
    if (badWeight) {
      root.querySelector('#sessionMore').open = true;
      root.querySelector(`#${badWeight}HouseWeight`).focus();
      toast(`House balls weigh ${HOUSE_MIN} to ${HOUSE_MAX} lb`);
      return;
    }
    // The date sits in the folded section, so an emptied box can't block the form: it means today.
    const fields = {
      date: f.date || todayISO(), center: f.center.trim(), lane: fmtLanes(f.lane),
      ball: ballChipsOn ? pickedName('ball') : f.ball.trim(),
      // Without the spare ball field, a session keeps the one it had.
      spareBallName: spareChipsOn ? pickedName('spare') : existing?.spareBallName ?? '',
      oil: f.oil, oilLength: f.oil === 'Unknown' ? null : oilFeet(f.oilLength ?? ''), notes: f.notes.trim(),
      // With league off the switch isn't shown, so a session keeps what it was.
      league: leagueOn ? f.league === 'on' : !!existing?.league,
    };
    if (existing) {
      // Fixing an older session doesn't change what Home's "Bowl at" repeats.
      if (existing === db.sessions.at(-1)) {
        db.settings.last = {
          center: fields.center, ball: fields.ball, spareBallName: fields.spareBallName, oil: fields.oil, oilLength: fields.oilLength, league: fields.league,
        };
      }
      // A game's start lane only means something on the same pair.
      const pair = pairLanes(fields.lane);
      for (const g of existing.games) if (g.startLane && !pair?.includes(g.startLane)) delete g.startLane;
      Object.assign(existing, fields);
      sortSessions(); // a new date can put it before or after other sessions
      save();
      go(`#/session/${existing.id}`);
      return;
    }
    db.settings.log = level;
    startSession(fields);
  });
}

// Move a finished game to another date: into a session already on that date, or a new one with
// the same center, lane, ball and oil. Opened from the game summary.
export function renderMove(root, sid, gid) {
  const session = findSession(sid);
  const game = findGame(sid, gid);
  if (!game?.done) {
    root.innerHTML = `<div class="page"><p>Game not found.</p><a class="btn" href="#/">Home</a></div>`;
    return;
  }
  const gameNo = session.games.indexOf(game) + 1;
  const only = session.games.length === 1;
  const back = `#/summary/${sid}/${gid}`;
  const where = esc(session.center || 'this center');
  const today = todayISO();
  let pick = null; // a session id, or 'new'
  let changed = false; // the date box has been touched

  root.innerHTML = `
    ${topbar({ back, title: `Move game ${gameNo}`, sub: fmtDate(session.date) })}
    <div class="page form">
      <div class="card">
        <div class="field">
          <label for="moveDate">Date it was bowled</label>
          <input id="moveDate" type="date" max="${today}" value="${esc(session.date)}">
        </div>
        <div class="field">
          <label id="moveToLabel">Put it in</label>
          <div class="move-to" id="moveTo" role="group" aria-labelledby="moveToLabel"></div>
          <p class="hint" id="moveHint" aria-live="polite"></p>
        </div>
      </div>
      <button type="button" class="btn primary block big" data-act="move" id="moveBtn">${icon('check')} Move game</button>
      <p class="hint center">To move the whole session, change its date with Edit on the session screen.</p>
    </div>`;

  const dateInput = root.querySelector('#moveDate');
  const box = root.querySelector('#moveTo');
  const label = root.querySelector('#moveToLabel');
  const hint = root.querySelector('#moveHint');
  const btn = root.querySelector('#moveBtn');

  // The choices for the date in the box: sessions already on that day, then a new session.
  const choices = () => {
    const date = dateInput.value;
    if (!date || date > today) return []; // a finished game can't be from a day still to come
    const list = db.sessions.filter((x) => x.date === date && x !== session).map((x) => ({
      id: x.id,
      center: x.center,
      label: [esc(x.center || 'Bowling session'), x.lane && esc(laneLabel(x.lane).toLowerCase()), plural(x.games.length, 'game')].filter(Boolean).join(' · '),
    }));
    if (date !== session.date) list.push({ id: 'new', label: only ? `Its own session at ${where}` : `A new session at ${where}` });
    return list;
  };

  const draw = () => {
    const list = choices();
    if (!list.some((c) => c.id === pick)) {
      pick = (list.find((c) => c.id !== 'new' && c.center === session.center) ?? list.find((c) => c.id === 'new') ?? list[0])?.id ?? null;
    }
    box.innerHTML = list.map((c) => `
      <button type="button" class="chip${c.id === pick ? ' on' : ''}" data-to="${c.id}" aria-pressed="${c.id === pick}">${c.label}</button>`).join('');
    label.hidden = !list.length;
    if (dateInput.value > today) hint.textContent = 'That day is still to come. Pick today or earlier.';
    else if (!list.length && changed && dateInput.value) hint.textContent = 'This game is already on that date. Pick another one.';
    else if (!list.length) hint.textContent = 'Pick the date this game was bowled.';
    else if (only && pick === 'new') hint.textContent = 'This is the session\'s only game, so the session moves with it, notes and all.';
    else if (only) hint.textContent = 'This is the session\'s only game, so the session joins that one. Its notes go along.';
    else hint.textContent = '';
    btn.disabled = !pick;
  };
  dateInput.addEventListener('input', () => {
    changed = true;
    draw();
  });
  draw();

  root.onclick = (e) => {
    // Back replaces this screen, like the other edit screens, so the phone's Back button
    // doesn't come back here from the summary.
    if (e.target.closest('.tb-back')) {
      e.preventDefault();
      go(back, { replace: true });
      return;
    }
    const to = e.target.closest('[data-to]');
    if (to) {
      pick = to.dataset.to;
      draw();
      return;
    }
    if (e.target.closest('[data-act="move"]') && pick) {
      const into = moveGame(session, game, dateInput.value, pick === 'new' ? null : pick);
      if (!into) { // moved or deleted from another copy of the app in the meantime
        go('#/', { replace: true });
        return;
      }
      toast(`Game moved to ${fmtDate(into.date)}`);
      go(`#/summary/${into.id}/${gid}`, { replace: true });
    }
  };
}

// A league night's handicap (from the league average going into it) and its series with it.
function leagueLine(s, series) {
  if (!s.league || !db.settings.league.on) return '';
  const st = leagueStanding(db.sessions, db.settings.league, s);
  const text = st.handicap == null
    ? `Handicap starts after ${LEAGUE_MIN_GAMES} league games <span class="nowrap">(${st.games} so far).</span>`
    : [`Handicap ${st.handicap} a game`, series != null && `series <strong>${series + 3 * st.handicap}</strong> with handicap`].filter(Boolean).join(' · ');
  return `<p class="meta" id="leagueLine"><span class="tag-league">League</span> ${text}</p>`;
}

// "3 strikes in 9 · 7.8 pins", plus pocket hits when enough were recorded.
function runText(r) {
  return [`${r.strikes} ${r.strikes === 1 ? 'strike' : 'strikes'} in ${r.n}`, `${r.pins.toFixed(1)} pins`,
    r.hitN >= MOVE_MIN && `${r.pocket}/${r.hitN} pocket`].filter(Boolean).join(' · ');
}

// On a pair of lanes: how your first balls and spares went on each lane, from the games that
// say which lane they started on.
const PAIR_GAP_MIN = 8; // first balls on each lane before a difference is pointed out
function pairCard(s) {
  const pair = pairLanes(s.lane);
  if (!pair) return '';
  const rows = pair.map((lane) => laneSplit([s]).find((r) => r.lane === lane)).filter(Boolean);
  if (!rows.length) return '';
  const [a, b] = rows;
  const gap = b && a.n >= PAIR_GAP_MIN && b.n >= PAIR_GAP_MIN ? pct(a.strikes, a.n) - pct(b.strikes, b.n) : 0;
  const better = gap >= 15 ? a : gap <= -15 ? b : null;
  return `
    <section class="card" id="pairSplit">
      <div class="card-h"><h3>Lane ${pair[0]} vs ${pair[1]}</h3>${infoButton('lanePair')}</div>
      <ul class="kv side">${rows.map((r) => kvRow(`Lane ${esc(r.lane)}`, fmtPct(r.strikes, r.n), {
        sub: `strikes · spares ${r.made} of ${r.chances}`,
        side: `${r.strikes} of ${r.n}`,
      })).join('')}</ul>
      ${better ? `<p class="hint">You struck more on lane ${esc(better.lane)}. The two lanes of a pair often play differently: watch where the ball hits on the other one, and move a board or two there only.</p>` : ''}
    </section>`;
}

// Feet moves during the session and how the first balls went before and after each one.
function movesCard(moves, hand) {
  if (!moves.length) return '';
  const side = (d) => ((d > 0) === (hand !== 'L') ? 'left' : 'right'); // boards count from the hand side
  return `
    <section class="card" id="moves">
      <div class="card-h"><h3>Your moves</h3><small>1st balls</small></div>
      <ul class="moves">${moves.map((m) => {
        const d = m.to - m.from;
        const { arrow: a } = m.before;
        const { arrow: b } = m.after;
        const arrow = a != null && b != null ? `, arrow ${a === b ? a : `${a} → ${b}`}` : '';
        return `
        <li>
          <span class="move-title">Game ${m.gameNo} · frame ${m.frame + 1}: feet ${m.from} → ${m.to} (${plural(Math.abs(d), 'board')} ${side(d)})${arrow}</span>
          <span class="sub">Before: ${runText(m.before)}</span>
          <span class="sub">After: ${runText(m.after)}</span>
        </li>`;
      }).join('')}</ul>
      <p class="hint">A move is a new feet board you kept for at least 2 balls; a one-off ball doesn't count. One session is a small sample, so look for the same pattern over a few sessions.</p>
    </section>`;
}

export function renderDetail(root, sid) {
  const s = findSession(sid);
  if (!s) {
    root.innerHTML = `<div class="page"><p>Session not found.</p><a class="btn" href="#/">Home</a></div>`;
    return;
  }
  const done = s.games.filter((g) => g.done);
  const average = avg(done.map((g) => g.score));
  const series = seriesOf(s);
  const st = computeStats([s]);

  root.innerHTML = `
    ${topbar({
      back: '#/',
      title: esc(s.center || 'Bowling session'),
      sub: fmtDate(s.date),
      right: `<a class="tb-action" href="#/session/${s.id}/edit" aria-label="Edit session">${icon('edit', 20)}</a>`,
    })}
    <div class="page">
      <div class="tiles four" id="sessionTiles">
        <div class="tile"><div class="tv">${s.games.length}</div><div class="tl">Games</div></div>
        <div class="tile"><div class="tv">${average === null ? '–' : Math.round(average)}</div><div class="tl">Average</div></div>
        <div class="tile"><div class="tv">${done.length ? Math.max(...done.map((g) => g.score)) : '–'}</div><div class="tl">High</div></div>
        <div class="tile"><div class="tv">${series ?? '–'}</div><div class="tl">Series</div></div>
        <div class="tile"><div class="tv">${fmtPct(st.strikes, st.firstBalls)}</div><div class="tl">Strikes</div></div>
        <div class="tile"><div class="tv">${fmtPct(st.sparesMade, st.spareChances)}</div><div class="tl">Spares made</div></div>
        <div class="tile"><div class="tv">${st.opensPerGame == null ? '–' : st.opensPerGame.toFixed(1)}</div><div class="tl">Open frames a game</div></div>
        <div class="tile"><div class="tv">${st.firstBallAvg === null ? '–' : st.firstBallAvg.toFixed(1)}</div><div class="tl">1st-ball pins</div></div>
      </div>
      ${leagueLine(s, series)}
      <p class="meta">${[s.lane && esc(laneLabel(s.lane)), s.ball && esc(s.ball), s.spareBallName && `${esc(s.spareBallName)} for spares`,
        s.oil && s.oil !== 'Unknown' && `${esc(s.oil)}${s.oilLength ? `, ${s.oilLength} ft` : ''}`].filter(Boolean).join(' · ')}</p>
      ${laneNoteRow(s)}
      ${s.notes ? `<p class="notes"><span class="notes-cap">Notes</span>${esc(s.notes)}</p>` : ''}
      ${tipsHTML(tips(st, db.settings.hand, null, db.settings.speedUnit, (leave) => spareAimFor(leave, db.sessions, db.practice, db.settings.hand)))}
      ${pairCard(s)}
      ${movesCard(sessionMoves(s), db.settings.hand)}
      ${s.center && done.length ? `<button type="button" class="link" data-act="stats" id="centerStats">See all your stats at ${esc(s.center)} →</button>` : ''}
      <ul class="list">
        ${s.games.map((g, i) => `
          <li>
            <a href="${g.done ? `#/summary/${s.id}/${g.id}` : `#/game/${s.id}/${g.id}`}">
              <span class="li-main"><span class="li-title">Game ${i + 1}</span>${g.done ? (g.typed != null ? '<span class="li-sub">Score typed in</span>' : '') : '<span class="li-sub">In progress</span>'}</span>
              <span class="score${g.done ? '' : ' live'}">${g.score}</span>
              <span class="chev">${icon('chevR', 18)}</span>
            </a>
          </li>`).join('')}
      </ul>
      <button class="btn primary block big" data-act="newgame">${icon('plus')} Bowl another game</button>
      <a class="btn block" href="#/score/${s.id}" id="addScore">${icon('edit', 20)} Add a score</a>
      <p class="quiet-delete"><button type="button" class="link danger-link" data-act="delete">${icon('trash', 16)} Delete this session</button></p>
    </div>`;

  root.onclick = (e) => {
    const actEl = e.target.closest('[data-act]');
    const act = actEl?.dataset.act;
    if (act === 'newgame') {
      const open = s.games.find((g) => !g.done);
      if (open) {
        toast('Finish the game in progress first');
        go(`#/game/${s.id}/${open.id}`);
        return;
      }
      const g = newGame(s);
      s.games.push(g);
      save();
      go(`#/game/${s.id}/${g.id}`);
    } else if (act === 'stats') {
      showStatsFor({ center: s.center });
    } else if (act === 'lanenote') {
      showLanes({ center: s.center, lane: actEl.dataset.lane ?? s.lane, sid: s.id, back: `#/session/${s.id}` });
    } else if (act === 'delete') {
      if (!confirm(`Delete this session and its ${plural(s.games.length, 'game')}? This cannot be undone.`)) return;
      s.games.forEach(unstampGoals);
      db.sessions.splice(db.sessions.indexOf(s), 1);
      save();
      go('#/');
    }
  };
}
