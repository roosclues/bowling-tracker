// End-of-game summary: score, how it compares, marks, and a frame-by-frame review. Any ball
// can be opened to add or change its details (feet, arrow, pin hit…) after the game. Your
// note on the lane sits above Another game, to add one while it's fresh.
// A game finished with a typed score (Add a score) shows the score and how it compares only,
// with Change score and a way back to logging its balls.

import { db, save, findSession, findGame, newGame, unstampGoals, currentGame, clearTypedScore } from '../storage.js';
import { marks, isFreshRack, isSplit, ALL_PINS } from '../scoring.js';
import { scoreboardHTML } from '../scoreboard.js';
import { computeStats, finishedGames, seriesOf, scoreWithSpares, spareAimFor } from '../stats.js';
import { leagueStanding } from '../league.js';
import { goalText } from '../goals.js';
import { tips } from '../tips.js';
import { hitLabel } from '../terms.js';
import { miniPins } from '../pins.js';
import { esc, fmtPct, go, avg, plural, fmtSpeed, toast, tapGuard } from '../util.js';
import { topbar, icon, tipsHTML } from '../ui.js';
import { reopenLastBall, ballsWithoutLine, resetEntry } from './game.js';
import { showLanes, laneNoteRow } from './lanes.js';
import { ballById, ballLabel, sessionHouseBall } from '../balls.js';
import { showStatsTab } from './stats.js';
import { milestones, milestonesForGame } from '../milestones.js';
import { shareGame, gameSummaryLine } from '../share.js';

// "Milestone: First 200 game · First turkey"; past 3, the first 2 and "+N more".
function milestonePill(list) {
  if (!list.length) return '';
  const names = list.length > 3 ? [...list.slice(0, 2).map((m) => m.label), `+${list.length - 2} more`] : list.map((m) => m.label);
  return `<button type="button" class="pill new-high milestone" data-act="milestones" id="milestonePill">${list.length === 1 ? 'Milestone' : 'Milestones'}: ${names.map(esc).join(' · ')}</button>`;
}

// Earlier games needed before "vs your average" means anything.
const MIN_FOR_AVERAGE = 3;
const shareOnce = tapGuard(1500); // drawing the picture takes a moment; one share sheet per tap

function shotRow(session, shots, i, m, f) {
  const s = shots[i];
  const fresh = isFreshRack(shots, i);
  const left = s.standing.length;
  // Entered by its count: how many pins it left is known, which ones isn't.
  const seen = !s.unknown;
  // A spare you missed: offer to practise that leave.
  const missed = fresh && seen && left > 0 && left < ALL_PINS.length && shots[i + 1]?.standing.length > 0;
  const parts = [];
  if (s.feet != null) parts.push(`Feet ${s.feet}`);
  if (s.target != null) parts.push(`Arrow ${s.target}`);
  if (s.breakpoint != null) parts.push(`Breakpoint ${s.breakpoint}`);
  if (s.hit) parts.push(hitLabel(s.hit));
  const ball = ballById(db.balls, s.ball);
  // No ball of yours, but which one it was: tonight's house ball, when the session names one.
  const house = !ball && typeof s.spareBall === 'boolean' ? sessionHouseBall(session, s.spareBall, db.balls) : null;
  if (ball) parts.push(esc(ballLabel(ball, db.balls)));
  else if (house) parts.push(esc(house));
  else if (s.spareBall) parts.push('Spare ball');
  if (s.speed != null) parts.push(fmtSpeed(s.speed, db.settings.speedUnit));
  const split = fresh && seen && isSplit(s.standing);
  let result = fresh ? 'Strike' : 'Spare';
  if (left === 10) result = 'No pins down';
  else if (left && !seen) result = `Left ${plural(left, 'pin')}`;
  else if (left) result = `Left ${s.standing.join('-')}${split ? ' <span class="tag-split">split</span>' : ''}`;
  return `
    <div class="shot-row">
      <span class="mark">${m[i]}</span>
      ${left && seen ? miniPins(s.standing, 34) : '<span class="mini-gap"></span>'}
      <div class="shot-info">
        <div>${result}</div>
        ${parts.length ? `<div class="sub">${parts.join(' · ')}</div>` : ''}
        ${(s.tags?.length || s.note) ? `<div class="sub">${[...(s.tags ?? []), s.note].filter(Boolean).map(esc).join(' · ')}</div>` : ''}
        ${missed ? `<a class="link" href="#/practice/${s.standing.join('-')}">Practice the ${s.standing.join('-')} →</a>` : ''}
      </div>
      <button type="button" class="shot-edit" data-f="${f}" data-s="${i}" aria-label="Edit frame ${f + 1}, ball ${i + 1}">${icon('edit', 18)}</button>
    </div>`;
}

export function render(root, sid, gid) {
  const session = findSession(sid);
  const game = findGame(sid, gid);
  if (!game) {
    root.innerHTML = `<div class="page"><p>Game not found.</p><a class="btn" href="#/">Home</a></div>`;
    return;
  }
  if (!game.done) {
    go(`#/game/${sid}/${gid}`, { replace: true });
    return;
  }
  const st = computeStats([{ ...session, games: [game] }]);
  const gameNo = session.games.indexOf(game) + 1;
  const hints = tips(st, db.settings.hand, null, db.settings.speedUnit, (leave) => spareAimFor(leave, db.sessions, db.practice, db.settings.hand));
  // A record when it was bowled: higher than every finished game before it.
  const allGames = finishedGames(db.sessions).map((x) => x.game);
  const earlier = allGames.slice(0, allGames.indexOf(game));
  const newHigh = earlier.length > 0 && game.score > Math.max(...earlier.map((g) => g.score));
  const reached = db.settings.goals.filter((g) => g.reachedGame === game.id);
  const unlocked = milestonesForGame(milestones(db.sessions), game.id);
  // Your average coming into this game.
  const before = earlier.length >= MIN_FOR_AVERAGE ? Math.round(avg(earlier.map((g) => g.score))) : null;
  const diff = before === null ? null : game.score - before;
  const withSpares = scoreWithSpares(game.frames);
  // The 3-game series, once this session's first three games are done (and this is one of them).
  const series = session.games.filter((g) => g.done).indexOf(game) < 3 ? seriesOf(session) : null;
  const missing = ballsWithoutLine(game).length;
  // Only offered to someone who logs feet and arrow: with Frame scores or Pins only, every
  // ball would be "missing" them, every game. Tapping a ball still opens it.
  const logsLine = db.settings.log === 'line' || db.settings.log === 'all';
  // On a league night: the score with the handicap from the league average going into it.
  const handicap = session.league && db.settings.league.on ? leagueStanding(db.sessions, db.settings.league, session).handicap : null;

  // The final score was typed in: no scoreboard, strikes or spares to show for this game.
  const typed = game.typed != null;
  const balls = game.frames.reduce((n, shots) => n + shots.length, 0);
  const hero = `
      <section class="hero final">
        <div class="hero-label">Final score</div>
        ${newHigh ? '<div class="pill new-high">New high game!</div>' : ''}
        ${reached.map((g) => `<div class="pill new-high goal-reached">Goal reached: ${goalText(g)}</div>`).join('')}
        ${milestonePill(unlocked)}
        <div class="final-score">${game.score}</div>
        ${handicap != null ? `<div class="hero-trend" id="withHandicap">With handicap: <b>${game.score + handicap}</b> (${game.score} + ${handicap})</div>` : ''}
        ${diff !== null ? `
          <div class="hero-trend" id="vsAverage">
            <b class="${diff > 0 ? 'up' : diff < 0 ? 'down' : ''}">${diff > 0 ? `+${diff}` : diff < 0 ? `${diff}` : '±0'}</b>
            vs your average (${before})
          </div>` : ''}
        ${typed ? '' : `<div class="sb-wrap">${scoreboardHTML(game.frames)}</div>`}
      </section>`;
  const seriesLine = series !== null ? `<p class="meta center" id="series">3-game series: <strong>${series}</strong></p>` : '';
  const nextUp = `
      <div class="next-up">${laneNoteRow(session)}</div>
      <div class="actions-row">
        <button class="btn primary" data-act="another">${icon('plus')} Another game</button>
        <a class="btn" href="#/">Done for today</a>
      </div>`;
  const moveBtn = `<button class="btn block" data-act="move" id="moveGame">${icon('calendar', 20)} Move to another date</button>`;
  const deleteBtn = `<button class="btn danger" data-act="delete">${icon('trash', 20)} Delete game</button>`;

  root.innerHTML = typed ? `
    ${topbar({ back: `#/session/${sid}`, title: `Game ${gameNo} summary`, sub: esc(session.center || '') })}
    <div class="page">
      ${hero}
      <p class="hint center" id="typedInfo">Score typed in${balls
        ? `. The ${plural(balls, 'ball')} you logged still count in your strike and spare stats.`
        : ', so there are no strikes or spares to show.'}</p>
      ${seriesLine}
      ${nextUp}
      <div class="actions-row">
        <button class="btn" data-act="changescore" id="changeScore">${icon('edit', 20)} Change score</button>
        ${deleteBtn}
      </div>
      ${moveBtn}
      <p class="hint center"><button type="button" class="link" data-act="logballs" id="logBalls">Have the scoresheet? Log the balls instead</button></p>
    </div>` : `
    ${topbar({
      back: `#/session/${sid}`, title: `Game ${gameNo} summary`, sub: esc(session.center || ''),
      right: `<button type="button" class="tb-action" data-act="share" id="shareGame" aria-label="Share this game">${icon('share', 20)}</button>`,
    })}
    <div class="page">
      ${hero}
      <p class="hint center">Tap any ball to add or change its details.</p>
      ${missing && logsLine ? `
        <button type="button" class="btn block" data-act="review" id="reviewBtn">${icon('edit', 20)} Add details · ${plural(missing, 'ball')} to fill in</button>` : ''}
      <div class="tiles four">
        <div class="tile"><div class="tv">${st.strikes}</div><div class="tl">Strikes</div></div>
        <div class="tile"><div class="tv">${st.sparesMade}/${st.spareChances}</div><div class="tl">Spares made</div></div>
        <div class="tile"><div class="tv">${st.opens}</div><div class="tl">Open frames</div></div>
        <div class="tile"><div class="tv">${st.firstBallAvg === null ? '–' : st.firstBallAvg.toFixed(1)}</div><div class="tl">1st-ball pins</div></div>
      </div>
      <p class="meta center">Strike rate ${fmtPct(st.strikes, st.firstBalls)} · Spare rate ${fmtPct(st.sparesMade, st.spareChances)}${st.splits ? ` · ${plural(st.splits, 'split')}` : ''}</p>
      ${withSpares > game.score ? `<p class="meta center" id="whatIf">If you'd picked up every spare: <strong>${withSpares}</strong></p>` : ''}
      ${seriesLine}

      ${tipsHTML(hints)}
      ${nextUp}

      <h3 class="section">Frame by frame</h3>
      <div class="frames-review">
        ${game.frames.map((shots, f) => {
          const m = marks(shots);
          return `<div class="fr"><div class="fr-n">${f + 1}</div><div class="fr-shots">${shots.map((_, i) => shotRow(session, shots, i, m, f)).join('')}</div></div>`;
        }).join('')}
      </div>

      <div class="actions-row">
        <button class="btn" data-act="undo">${icon('undo', 20)} Undo last ball</button>
        ${deleteBtn}
      </div>
      ${moveBtn}
    </div>`;

  // Editing screens replace the summary in the history and come back to it with replace too,
  // so the phone's Back button skips them.
  root.onclick = (e) => {
    const ball = e.target.closest('[data-f]');
    if (ball) {
      go(`#/edit/${sid}/${gid}/${ball.dataset.f}/${ball.dataset.s}`, { replace: true });
      return;
    }
    const act = e.target.closest('[data-act]')?.dataset.act;
    if (act === 'review') {
      go(`#/review/${sid}/${gid}`, { replace: true });
    } else if (act === 'share' && shareOnce()) {
      shareGame(session, game, { gameNo, summary: gameSummaryLine(st, game.score), handicap }).catch((err) => toast(`Could not share the game: ${err.message}`));
    } else if (act === 'milestones') {
      showStatsTab('lifetime', '#milestones');
    } else if (act === 'move') {
      go(`#/move/${sid}/${gid}`, { replace: true });
    } else if (act === 'changescore') {
      go(`#/score/${sid}/${gid}`, { replace: true });
    } else if (act === 'logballs') {
      // One game in progress at a time: it's what Home and the Bowl tab continue. Go to it,
      // as the session's "Bowl another game" does.
      const open = currentGame();
      if (open) {
        toast('Finish the game in progress first');
        go(`#/game/${open.session.id}/${open.game.id}`);
        return;
      }
      if (!confirm(`Take away the typed score (${game.score}) and log this game ball by ball?`)) return;
      clearTypedScore(game);
      resetEntry(); // nothing left over from before the score was typed
      save();
      go(`#/game/${sid}/${gid}`, { replace: true });
    } else if (act === 'lanenote') {
      showLanes({ center: session.center, lane: e.target.closest('[data-act]').dataset.lane ?? session.lane, sid, back: `#/summary/${sid}/${gid}` });
    } else if (act === 'another') {
      const open = session.games.find((g) => !g.done);
      const g = open ?? newGame(session);
      if (!open) session.games.push(g);
      save();
      go(`#/game/${sid}/${g.id}`);
    } else if (act === 'undo') {
      if (!confirm('Take back the last ball and reopen this game?')) return;
      reopenLastBall(game);
      go(`#/game/${sid}/${gid}`, { replace: true });
    } else if (act === 'delete') {
      if (!confirm('Delete this game? This cannot be undone.')) return;
      unstampGoals(game);
      session.games.splice(session.games.indexOf(game), 1);
      save();
      go(`#/session/${sid}`);
    }
  };
}
