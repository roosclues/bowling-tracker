// A game's final score, typed in: for a game that isn't logged ball by ball.
// - With What to log on Score only, the game screen hands over to this one
//   (#/score/<sid>/<gid>); the What to log chips here lead back to the balls.
// - "Add a score" on Home (#/score: the score goes into the session on that date at that
//   center, or starts one) and on a session (#/score/<sid>) adds a game afterwards. A game in
//   progress there is finished rather than left open beside the new one, and the screen says so.
// - "Change score" on a typed game's summary (#/score/<sid>/<gid>).
// The game counts toward scores (average, high, series, handicap). Balls already logged in it
// stay, and count in the ball stats like any others.

import { db, save, findSession, findGame, newGame, addSession, sessionOn, setTypedScore, requestPersist } from '../storage.js';
import { scoreGame, maxScore } from '../scoring.js';
import { infoButton, logLabel } from '../terms.js';
import { topbar, icon, logChips } from '../ui.js';
import { esc, todayISO, fmtDate, go, toast, plural, tapGuard } from '../util.js';

const once = tapGuard(); // one game per tap

const notFound = (what) => `<div class="page"><p>${what} not found.</p><a class="btn" href="#/">Home</a></div>`;
const ballsIn = (game) => (game ? game.frames.reduce((n, shots) => n + shots.length, 0) : 0);

export function render(root, sid, gid) {
  const session = sid ? findSession(sid) : null;
  if (sid && !session) {
    root.innerHTML = notFound('Session');
    return;
  }
  // The game to finish: the one asked for, else the session's game in progress, else a new one.
  const game = gid ? findGame(sid, gid) : session?.games.find((g) => !g.done) ?? null;
  if (gid && !game) {
    root.innerHTML = notFound('Game');
    return;
  }
  // Logged ball by ball to the end: its score comes from its balls.
  if (game?.done && game.typed == null) {
    go(`#/summary/${sid}/${game.id}`, { replace: true });
    return;
  }

  const changing = game?.typed != null;
  // Opened for the game being bowled: What to log sits here too, to go back to the balls.
  const bowling = !!gid && !changing;
  // That only happens with What to log on Score only; with another choice the balls are asked for.
  if (bowling && db.settings.log !== 'score') {
    go(`#/game/${sid}/${gid}`, { replace: true });
    return;
  }
  const last = db.settings.last ?? {};
  const leagueOn = db.settings.league.on;
  const today = todayISO();
  const gameNo = session ? (game ? session.games.indexOf(game) + 1 : session.games.length + 1) : 0;
  const back = changing ? `#/summary/${sid}/${game.id}` : session ? `#/session/${sid}` : '#/';
  const centers = [...new Set(db.sessions.map((s) => s.center).filter(Boolean))].reverse();

  root.innerHTML = `
    ${topbar({
      back,
      title: changing ? `Game ${gameNo} · change score` : session ? `Game ${gameNo} · final score` : 'Add a score',
      sub: session ? `${esc(session.center || 'Bowling')} · ${fmtDate(session.date)}` : '',
    })}
    <form class="page form" id="scoreForm" autocomplete="off" novalidate>
      <div class="card">
        <div class="field">
          <label for="finalScore">Final score</label>
          <input id="finalScore" type="number" inputmode="numeric" min="0" max="300" step="1" placeholder="e.g. 187" value="${changing ? game.typed : ''}" aria-describedby="scoreProblem scoreHint">
          <p class="hint lane-hint warn" id="scoreProblem" aria-live="polite" hidden></p>
          <p class="hint" id="scoreHint"></p>
        </div>
      </div>
      ${session ? '' : `
      <details class="card more" id="scoreMore">
        <summary>More details <small>date, center</small></summary>
        <div class="field">
          <label for="scoreDate">Date it was bowled</label>
          <input id="scoreDate" type="date" max="${today}" value="${today}">
        </div>
        <div class="field">
          <label for="scoreCenter">Bowling center</label>
          <input id="scoreCenter" list="scoreCenters" placeholder="e.g. Strike Zone Lanes" value="${esc(last.center ?? '')}">
          <datalist id="scoreCenters">${centers.map((c) => `<option value="${esc(c)}">`).join('')}</datalist>
        </div>
        ${leagueOn ? `
        <label class="switch-row" id="scoreLeagueRow">
          <span><span class="sw-label">League night</span><span class="hint">Counts toward your league average and handicap.</span></span>
          <input type="checkbox" class="switch" id="scoreLeague"${last.league ? ' checked' : ''}>
        </label>` : ''}
      </details>
      <p class="hint center" id="scoreWhere" aria-live="polite"></p>`}
      <button class="btn primary block big" type="submit" id="saveScore">${icon('check')} Save score</button>
      ${changing ? '' : `<button class="btn block" type="button" data-act="another" id="saveScoreMore">${icon('plus', 20)} Save · add another game</button>`}
      ${bowling ? `
      <div class="field log-level" id="logLevel">
        <label>What to log ${infoButton('log')}</label>
        <div class="seg full log-chips" role="group" aria-label="What to log">${logChips('score')}</div>
      </div>` : ''}
    </form>`;

  const input = root.querySelector('#finalScore');
  const problem = root.querySelector('#scoreProblem');
  const hint = root.querySelector('#scoreHint');
  const dateInput = root.querySelector('#scoreDate');
  const centerInput = root.querySelector('#scoreCenter');
  const leagueRow = root.querySelector('#scoreLeagueRow');
  const where = root.querySelector('#scoreWhere');

  // From Home: the date and center typed, and the session already there, if any.
  const place = () => {
    const date = dateInput.value || today;
    const center = centerInput.value.trim();
    return { date, center, into: sessionOn(date, center) };
  };
  // Where the score goes: the session and the game, each null while it's still to be made.
  const target = () => {
    if (session) return { session, game };
    const { into } = place();
    return { session: into, game: into?.games.find((g) => !g.done) ?? null };
  };

  // What the score counts for, and from Home where it goes: both follow the date and center.
  const describe = () => {
    const to = target();
    const balls = ballsIn(to.game);
    hint.textContent = balls
      ? `The ${plural(balls, 'ball')} you logged in this game stay saved and still count in your strike and spare stats.`
      : 'Counts toward your average, high game and series. Strikes and spares aren\'t counted for a game added this way.';
    if (session) return;
    const { date, center, into } = place();
    const at = center ? ` at ${center}` : '';
    const day = date === today ? 'today' : `on ${fmtDate(date)}`;
    const night = into?.league && leagueOn ? 'league night' : 'session';
    if (date > today) where.textContent = 'That day is still to come. Pick today or earlier.';
    // A game in progress with balls logged is finished by this score: say so, it isn't a new game.
    else if (balls) where.textContent = `Finishes game ${into.games.indexOf(to.game) + 1}, in progress${at} ${day} (${plural(balls, 'ball')} logged).`;
    else if (into) where.textContent = `Goes into your ${night}${at} ${day} (${plural(into.games.filter((g) => g.done).length, 'game')} so far).`;
    else where.textContent = `Starts a new session${at} ${day}.`;
    // League night is the session's: only asked when this score starts one.
    if (leagueRow) leagueRow.hidden = !!into;
  };
  dateInput?.addEventListener('input', describe);
  centerInput?.addEventListener('input', describe);
  describe();

  // The score typed, or what's wrong with it. With balls logged, a game can't end below what
  // its frames already add up to, or above what the balls left could still bring.
  const read = (g) => {
    const text = input.value.trim();
    const score = Number(text);
    if (!/^\d+$/.test(text) || score > 300) return { error: 'Type a whole number from 0 to 300.' };
    if (!ballsIn(g)) return { score };
    const low = scoreGame(g.frames).total;
    const high = maxScore(g.frames);
    if (score < low) return { error: `The balls logged in this game already add up to ${low}, so its final score can't be lower.` };
    if (score > high) return { error: `With the balls logged in this game, it can't end above ${high}.` };
    return { score };
  };

  const saveScore = (another) => {
    const to = target();
    const { score, error } = read(to.game);
    problem.textContent = error ?? '';
    problem.hidden = !error;
    if (error) {
      input.focus();
      return;
    }
    if (!session && place().date > today) return; // the line above the buttons says why
    if (!once()) return;

    let s = to.session;
    if (!s) {
      const { date, center } = place();
      const league = leagueOn && !!root.querySelector('#scoreLeague')?.checked;
      s = addSession({ date, center, lane: '', ball: last.ball ?? '', oil: last.oil || 'Unknown', notes: '', league }, []);
      // Like starting a session: Home's "Bowl at" repeats the newest one.
      if (s === db.sessions.at(-1)) db.settings.last = { center, ball: s.ball, oil: s.oil, league };
      requestPersist();
    }
    let g = to.game;
    if (!g) {
      g = newGame();
      s.games.push(g);
    }
    setTypedScore(s, g, score);
    save();
    if (another) {
      toast(`Game ${s.games.indexOf(g) + 1} saved: ${score}`);
      go(`#/score/${s.id}`, { replace: true });
    } else {
      go(`#/summary/${s.id}/${g.id}`, { replace: true });
    }
  };

  root.querySelector('#scoreForm').addEventListener('submit', (e) => {
    e.preventDefault();
    saveScore(false);
  });
  root.onclick = (e) => {
    // Changing a score replaced its summary, like the other edit screens: Back goes back the same way.
    if (changing && e.target.closest('.tb-back')) {
      e.preventDefault();
      go(back, { replace: true });
      return;
    }
    // Another What to log choice: back to this game's balls.
    const log = e.target.closest('[data-log]')?.dataset.log;
    if (log && log !== 'score') {
      db.settings.log = log;
      save();
      toast(`What to log: ${logLabel(log)}`);
      go(`#/game/${sid}/${gid}`, { replace: true });
      return;
    }
    if (e.target.closest('[data-act="another"]')) saveScore(true);
  };

  // Ready to type. Not when changing a score: the number there is to be read first.
  if (!changing) input.focus();
}
