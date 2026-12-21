// Home: continue/start bowling, practice, adding a score and goals, headline stats, session history.

import { db, currentGame, backupDue } from '../storage.js';
import { computeStats, progress, practiceByLeave } from '../stats.js';
import { goalStatus, GOAL_WINDOW, GOAL_MIN_GAMES } from '../goals.js';
import { goalListHTML } from './goals.js';
import { startSession } from './session.js';
import { showLanes } from './lanes.js';
import { laneWarning, hasAvoid } from '../lanenotes.js';
import { sparkline } from '../charts.js';
import { icon } from '../ui.js';
import { logLabel } from '../terms.js';
import { APP_VERSION } from '../version.js';
import { notesFor } from '../changelog.js';
import { esc, fmtPct, dateParts, avg, plural, todayISO, tapGuard, fmtMonth } from '../util.js';

const RECENT_GAMES = GOAL_WINDOW; // the hero average and goals look at the same games
const once = tapGuard(1000); // one session per tap, even if the screen hasn't changed yet

// "the 10 pin" or "the 3-6-10".
const leaveName = (pins) => (pins.length === 1 ? `the ${pins[0]} pin` : `the ${pins.join('-')}`);

// Today's practice in one line, for the leave you worked on most. Empty if none today.
function practiceToday() {
  const today = todayISO();
  const top = [...practiceByLeave(db.practice, today).values()].filter((e) => e.todayN)
    .sort((a, b) => b.todayN - a.todayN)[0];
  if (!top) return '';
  return `
    <a class="hero-trend" id="practiceToday" href="#/practice/${top.leave.join('-')}">
      Today's practice: <b>${top.todayMade}/${top.todayN}</b> on ${leaveName(top.leave)}
    </a>`;
}

function sessionRow(s) {
  const d = dateParts(s.date);
  return `
    <li>
      <a href="#/session/${s.id}">
        <span class="date-badge"><b>${d.day}</b><i>${esc(d.month)}</i></span>
        <span class="li-main">
          <span class="li-title">${esc(s.center || 'Bowling')}</span>
          <span class="li-sub">${esc(d.weekday)}${s.league && db.settings.league.on ? ' · <span class="tag-league">League</span>' : ''}${s.ball ? ' · ' + esc(s.ball) : ''}</span>
        </span>
        <span class="li-scores">${s.games.map((g) => `<span class="sc${g.done ? '' : ' live'}">${g.score}</span>`).join('')}</span>
      </a>
    </li>`;
}

// Sessions newest first, one group per month with that month's average. The latest two
// months are open; older ones start collapsed.
function sessionGroups(sessions) {
  const months = new Map();
  for (const s of sessions) {
    const key = s.date.slice(0, 7);
    months.set(key, [...(months.get(key) ?? []), s]);
  }
  return [...months].map(([key, list], i) => {
    const name = fmtMonth(key);
    const scores = list.flatMap((s) => s.games.filter((g) => g.done).map((g) => g.score));
    const sub = [scores.length && `avg ${Math.round(avg(scores))}`, plural(scores.length, 'game')].filter(Boolean).join(' · ');
    return `
      <details class="month"${i < 2 ? ' open' : ''}>
        <summary><span class="month-name">${esc(name)}</span><span class="month-sub">${sub}</span></summary>
        <ul class="list sessions">${list.map(sessionRow).join('')}</ul>
      </details>`;
  }).join('');
}

export function render(root) {
  const cur = currentGame();
  const all = computeStats(db.sessions);
  const recent = all.scores.slice(-RECENT_GAMES);
  const recentAvg = recent.length ? Math.round(avg(recent)) : null;
  const sessions = db.sessions.slice().reverse();
  const backup = backupDue();
  const goals = db.settings.goals.length ? goalStatus(db.sessions, db.settings.goals) : null;
  // Goals need a few games to measure; once some are set, their card has an Edit link instead.
  const offerGoals = !goals && all.games.length >= GOAL_MIN_GAMES;
  const prog = progress(db.sessions);
  const change = prog && Math.round(prog.last.average) - Math.round(prog.first.average);
  // Notes newer than the version last seen, even when this update itself had none.
  const notes = notesFor(APP_VERSION);
  const whatsNew = db.settings.seenVersion !== APP_VERSION && notes && notes.version > (db.settings.seenVersion ?? '') && notes;
  // Same center, ball and oil as last time: start in one tap, with the form one link away.
  const last = db.settings.last ?? {};
  const again = !cur && last.center;
  // The alley and lanes you've marked at that center, before you get a lane at the desk.
  const warn = again && laneWarning(db.laneNotes, last.center);
  const avoid = warn && hasAvoid(db.laneNotes, last.center);
  // Lane notes, once there's an alley to note: always one tap away.
  const lanesBtn = db.sessions.length || db.laneNotes.length;

  const ctas = `
    ${cur ? `<a class="btn primary block big" href="#/game/${cur.session.id}/${cur.game.id}">${icon('ball')} Continue game · ${cur.game.score}</a>` : ''}
    ${again ? `
      <button type="button" class="btn primary block big" data-act="again" id="bowlAgain">${icon('ball')} Bowl at ${esc(last.center)}</button>
      <p class="hero-foot" id="bowlAgainInfo">${[db.settings.league.on && last.league && 'League night', last.ball && esc(last.ball), logLabel(db.settings.log)].filter(Boolean).join(' · ')}</p>
      ${warn ? `<a class="hero-foot lane-warn${avoid ? ' warn' : ''}" id="laneWarn" href="#/lanes" data-act="lanes">${warn}</a>` : ''}` : ''}
    <a class="btn ${cur || again ? 'on-dark' : 'primary'} block big" href="#/new">${icon('plus')} ${again ? 'New session…' : 'New session'}</a>
    <div class="actions-row quick">
      <a class="btn on-dark" href="#/practice">${icon('target', 20)}<span>Spare practice</span></a>
      <a class="btn on-dark" href="#/score" id="addScore">${icon('edit', 20)}<span>Add a score</span></a>
      ${lanesBtn ? `<a class="btn on-dark" href="#/lanes" data-act="lanes" id="laneNotesBtn">${icon('note', 20)}<span>Lane notes</span></a>` : ''}
      ${offerGoals ? `<a class="btn on-dark" href="#/goals">${icon('flag', 20)}<span>Set a goal</span></a>` : ''}
    </div>
    ${practiceToday()}`;

  root.innerHTML = `
    <header class="topbar brand">
      <span class="logo">${icon('ball', 22)}</span>
      <div class="tb-title"><div class="t1">Bowling Tracker</div></div>
    </header>
    <div class="page">
      ${whatsNew ? `
        <a class="banner" href="#/changelog">
          ${icon('list')}
          <span><strong>Updated: ${esc(whatsNew.title)}</strong>
          <span>Tap to see what's new in this version.</span></span>
        </a>` : ''}
      ${backup ? `
        <a class="banner" href="#/settings">
          ${icon('download')}
          <span><strong>Time for a backup</strong>
          <span>${backup.never ? 'No backup yet' : `Last backup ${plural(backup.days, 'day')} ago`}, ${plural(backup.sessions, 'session')} since. Your games live only on this phone: tap to save a copy.</span></span>
        </a>` : ''}

      ${all.games.length ? `
        <section class="hero">
          <div class="hero-row">
            <div>
              <div class="hero-label">Average · last ${plural(recent.length, 'game')}</div>
              <div class="hero-num">${recentAvg}</div>
            </div>
            <dl class="hero-side">
              <div><dt>High</dt><dd>${all.high}</dd></div>
              <div><dt>Games</dt><dd>${all.games.length}</dd></div>
            </dl>
          </div>
          ${prog ? `
            <a class="hero-trend" href="#/stats">
              <b class="${change > 0 ? 'up' : change < 0 ? 'down' : ''}">${change > 0 ? `▲ +${change}` : change < 0 ? `▼ ${change}` : '= same'}</b>
              average, last ${prog.k} games vs. your first ${prog.k}
            </a>` : ''}
          ${sparkline(recent)}
          ${ctas}
        </section>
        ${all.firstBalls ? `
        <div class="tiles" id="homeTiles">
          <div class="tile"><div class="tv">${fmtPct(all.strikes, all.firstBalls)}</div><div class="tl">Strikes</div></div>
          <div class="tile"><div class="tv">${fmtPct(all.sparesMade, all.spareChances)}</div><div class="tl">Spares made</div></div>
          <div class="tile"><div class="tv">${all.firstBallAvg === null ? '–' : all.firstBallAvg.toFixed(1)}</div><div class="tl">1st-ball pins</div></div>
        </div>` : ''}` : `
        <section class="hero welcome">
          <h2>Welcome to your bowling log</h2>
          <p>Log every ball: where your feet started, which arrow the ball rolled over, and which pins were left. After a few games, Stats shows which lines get you the most strikes.</p>
          ${ctas}
          <p class="hero-foot">New to the terms? <a href="#/help">Read the quick guide</a> · Left-handed? <a href="#/settings">Settings</a></p>
        </section>
        <h3 class="section">How it works</h3>
        <ol class="steps">
          <li><b>1</b><span><strong>Start a session</strong>Pick your bowling center, lane and ball.</span></li>
          <li><b>2</b><span><strong>Log every ball</strong>Tap the pins left standing, your feet board and the arrow you crossed.</span></li>
          <li><b>3</b><span><strong>See what works</strong>Stats ranks your feet + arrow lines by strike rate, so you know where to stand.</span></li>
        </ol>`}

      ${goals ? `
        <section class="card" id="homeGoals">
          <div class="card-h"><h3>Goals</h3><a class="link" href="#/goals">Edit</a></div>
          ${goalListHTML(goals)}
        </section>` : ''}

      ${sessions.length ? `<h3 class="section">Sessions</h3>
      <div id="sessionMonths">${sessionGroups(sessions)}</div>` : ''}
    </div>`;

  root.onclick = (e) => {
    const act = e.target.closest('[data-act]')?.dataset.act;
    if (act === 'lanes') {
      e.preventDefault();
      showLanes({ center: last.center });
    } else if (act === 'again' && once()) {
      startSession({
        date: todayISO(), center: last.center, lane: '', ball: last.ball ?? '', spareBallName: last.spareBallName ?? '',
        oil: last.oil || 'Unknown', oilLength: last.oilLength ?? null, notes: '', league: !!last.league,
      });
    }
  };
}
