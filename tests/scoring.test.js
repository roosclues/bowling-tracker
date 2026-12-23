import { scoreGame, nextShot, gameDone, marks, isSplit, frameDone, repairFrame, maxScore, pinsBefore, countShot, leaveUnknown, withSeen } from '../js/scoring.js';
import { normalizeDB, compactJSON } from '../js/normalize.js';
import {
  computeStats, progress, personalBests, sessionAverages, seriesScores, seriesOf, scoreWithSpares,
  sessionMoves, spareAimFor, monthlyStats, lifetimeTotals, scoreSpread, finishedGames, sparePinsLost,
  scoreSwing, rollingAverage, strikeChains, frameMap, frameTrend, dataChanged, stopCaching, gameMarks,
} from '../js/stats.js';
import { leagueStanding, LEAGUE_DEFAULTS } from '../js/league.js';
import { goalStatus, goalsCrossed, goalText } from '../js/goals.js';
import { tips } from '../js/tips.js';
import { notesFor } from '../js/changelog.js';
import { gameSummaryLine } from '../js/share.js';
import { milestones, milestonesForGame, nextMilestones, milestoneProgress } from '../js/milestones.js';
import { carryNote } from '../js/terms.js';
import { spareAim, keyPin, adjustAim, aimText } from '../js/spares.js';
import {
  findNote, saveNote, notesAt, laneWarning, parseLanes, fmtLanes, laneLabel, pairFor, laneKey, notesFor as laneNotesFor, alleyNote, hasAvoid,
  startLaneAfter,
} from '../js/lanenotes.js';
import {
  gamesWith, careStatus, careReminders, renameInSessions, ballUsed, ballLabel, ballByName, twinProblem, labelsOf, relabelSessions,
  houseLabel, houseWeight, lastHouseWeight, sessionHouseBall,
} from '../js/balls.js';
import { laneOfFrame, ballSplit, laneSplit } from '../js/stats.js';
import { ruleOf31 } from '../js/terms.js';
import { leaveRead, ballRead, gameRead, coachContext, answer, brief, questions, recap } from '../js/coach.js';
import { plural } from '../js/util.js';

// Build frames from a list of pin counts, e.g. [10, 7, 3, ...].
function game(rolls) {
  const frames = Array.from({ length: 10 }, () => []);
  let available = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10];
  for (const k of rolls) {
    const pos = nextShot(frames);
    if (!pos) throw new Error('too many rolls');
    if (pos.shot === 0) available = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10];
    const standing = available.slice(k);
    frames[pos.frame].push({ standing });
    available = standing.length ? standing : [1, 2, 3, 4, 5, 6, 7, 8, 9, 10];
  }
  return frames;
}

const results = [];
function test(name, fn) {
  try {
    fn();
    results.push({ name, ok: true });
  } catch (e) {
    results.push({ name, ok: false, msg: e.message });
  }
}
function eq(actual, expected) {
  const a = JSON.stringify(actual);
  const b = JSON.stringify(expected);
  if (a !== b) throw new Error(`expected ${b}, got ${a}`);
}

test('perfect game is 300', () => {
  const g = game(Array(12).fill(10));
  eq(scoreGame(g).total, 300);
  eq(gameDone(g), true);
  eq(marks(g[9]), ['X', 'X', 'X']);
});

test('all gutters is 0', () => {
  const g = game(Array(20).fill(0));
  eq(scoreGame(g).total, 0);
  eq(gameDone(g), true);
  eq(marks(g[0]), ['-', '-']);
});

test('all 5/5 spares with a 5 bonus is 150', () => {
  const g = game(Array(21).fill(5));
  eq(scoreGame(g).total, 150);
  eq(marks(g[9]), ['5', '/', '5']);
});

test('open 10th frame ends after two balls', () => {
  const g = game([...Array(18).fill(0), 7, 2]);
  eq(gameDone(g), true);
  eq(scoreGame(g).total, 9);
});

test('10th frame spare earns a third ball', () => {
  const g = game([...Array(18).fill(0), 7, 3]);
  eq(gameDone(g), false);
  eq(nextShot(g), { frame: 9, shot: 2 });
  g[9].push({ standing: [] });
  eq(scoreGame(g).total, 20);
  eq(marks(g[9]), ['7', '/', 'X']);
});

test('10th frame strike then 7 then spare', () => {
  const g = game([...Array(18).fill(0), 10, 7, 3]);
  eq(gameDone(g), true);
  eq(scoreGame(g).total, 20);
  eq(marks(g[9]), ['X', '7', '/']);
});

test('0 then 10 on second ball is a spare, not a strike', () => {
  const g = game([0, 10, 3, 0]);
  eq(marks(g[0]), ['-', '/']);
  eq(scoreGame(g).cumulative.slice(0, 2), [13, 16]);
});

test('strike bonus waits for the next two balls', () => {
  const g = game([10, 4]);
  eq(scoreGame(g).cumulative[0], null);
  const g2 = game([10, 4, 3]);
  eq(scoreGame(g2).cumulative.slice(0, 2), [17, 24]);
});

test('known mixed game scores 167', () => {
  // X 7/ 9- X -8 8/ -6 X X X81
  const g = game([10, 7, 3, 9, 0, 10, 0, 8, 8, 2, 0, 6, 10, 10, 10, 8, 1]);
  eq(scoreGame(g).total, 167);
});

test('frame done rules', () => {
  eq(frameDone(0, [{ standing: [] }]), true);
  eq(frameDone(0, [{ standing: [7] }]), false);
  eq(frameDone(9, [{ standing: [] }, { standing: [] }]), false);
});

test('split detection', () => {
  eq(isSplit([7, 10]), true);
  eq(isSplit([4, 6]), true);
  eq(isSplit([3, 10]), true);
  eq(isSplit([2, 8]), false);
  eq(isSplit([1, 7]), false);
  eq(isSplit([10]), false);
  // side by side with the pin in front down
  eq(isSplit([5, 6]), true);
  eq(isSplit([9, 10]), true);
  eq(isSplit([4, 5]), true);
  // ...but not when the front pin is still standing
  eq(isSplit([2, 4, 5]), false);
  eq(isSplit([6, 9, 10]), false);
  eq(isSplit([2, 4]), false);
});

test('restore rejects files that are not backups', () => {
  for (const bad of [null, {}, { foo: 1 }, { sessions: 'x' }, { sessions: [{ id: 'a' }] }]) {
    let threw = false;
    try { normalizeDB(bad); } catch { threw = true; }
    eq(threw, true);
  }
});

test('restore replaces unsafe ids', () => {
  const db = normalizeDB({ sessions: [{ id: 'x"><img src=x onerror=alert(1)>', games: [{ id: '"><b>' }] }] });
  eq(/^\w+$/.test(db.sessions[0].id), true);
  eq(/^\w+$/.test(db.sessions[0].games[0].id), true);
});

test('restore repairs damaged games instead of crashing', () => {
  const db = normalizeDB({ sessions: [{ id: 'a', date: 'nope', games: [{}, { frames: 'x' }] }] });
  eq(db.sessions[0].games.map((g) => [g.frames.length, g.done, g.score]), [[10, false, 0], [10, false, 0]]);
  eq(/^\d{4}-\d{2}-\d{2}$/.test(db.sessions[0].date), true);
});

test('restore drops impossible pins and bad numbers', () => {
  const frames = [[{ standing: [11, '3', 3, 3, 7], feet: 99, target: 10, speed: 'fast', hit: 'zap', tags: ['ok', 5] }]];
  const shot = normalizeDB({ sessions: [{ id: 'a', games: [{ id: 'g', frames }] }] }).sessions[0].games[0].frames[0][0];
  eq(shot.standing, [3, 7]);
  eq([shot.feet, shot.target, shot.speed, shot.hit, shot.tags], [null, 10, null, null, ['ok']]);
});

test('restore recomputes score and done from the balls', () => {
  const perfect = game(Array(12).fill(10));
  const g = normalizeDB({ sessions: [{ id: 'a', games: [{ id: 'g', frames: perfect, score: 5, done: false }] }] }).sessions[0].games[0];
  eq([g.score, g.done], [300, true]);
});

test('restore ignores balls after an unfinished frame', () => {
  const frames = [[{ standing: [10] }], [{ standing: [] }]];
  const g = normalizeDB({ sessions: [{ id: 'a', games: [{ id: 'g', frames }] }] }).sessions[0].games[0];
  eq(g.frames[1].length, 0);
});

test('restore keeps a known theme and resets an unknown one to Midnight lanes', () => {
  eq(normalizeDB({ sessions: [], settings: { skin: 'minimal' } }).settings.skin, 'minimal');
  eq(normalizeDB({ sessions: [], settings: { skin: '<b>' } }).settings.skin, 'classic');
  eq(normalizeDB({ sessions: [] }).settings.skin, 'classic');
});

// A session on `date` with one finished game per list of rolls.
function session(date, ...rollLists) {
  return normalizeDB({
    sessions: [{ id: date.replace(/-/g, ''), date, games: rollLists.map((r, i) => ({ id: `g${i}`, frames: game(r) })) }],
  }).sessions[0];
}
const OPEN_90 = Array(10).fill([9, 0]).flat();
const SPARES_190 = [...Array(10).fill([9, 1]).flat(), 9];
const TURKEY_141 = [10, 10, 10, ...Array(7).fill([9, 0]).flat()];

test('progress waits for 4 finished games', () => {
  eq(progress([session('2026-10-01', OPEN_90, OPEN_90, OPEN_90)]), null);
});

test('progress compares the first and last games', () => {
  const p = progress([session('2026-10-01', OPEN_90, OPEN_90), session('2026-10-08', SPARES_190, SPARES_190)]);
  eq([p.k, p.first.average, p.last.average, p.first.opens, p.last.opens], [2, 90, 190, 20, 0]);
  eq([p.first.sparesMade, p.last.sparesMade, p.last.spareChances], [0, 20, 20]);
});

test('progress uses at most 10 games a side', () => {
  const many = Array.from({ length: 25 }, () => OPEN_90);
  eq(progress([session('2026-10-01', ...many)]).k, 10);
});

test('personal bests and where they were set', () => {
  const st = computeStats([
    session('2026-10-01', OPEN_90, OPEN_90),
    session('2026-10-08', TURKEY_141),
    session('2026-10-15', SPARES_190, TURKEY_141),
  ]);
  const b = personalBests(st);
  eq([b.high.score, b.high.session.date], [190, '2026-10-15']);
  eq([b.strikes.strikes, b.strikes.session.date, b.streak.streak], [3, '2026-10-08', 3]);
  eq([b.fewestOpens.opens, b.fewestOpens.session.date], [0, '2026-10-15']);
  eq([b.session.average, b.session.games, b.session.session.date], [165.5, 2, '2026-10-15']);
  eq(sessionAverages(st).map((x) => [x.average, x.games]), [[90, 2], [141, 1], [165.5, 2]]);
});

test('a perfect game is 12 strikes in a row', () => {
  eq(personalBests(computeStats([session('2026-10-01', Array(12).fill(10))])).streak.streak, 12);
});

test('3-game series uses the first three finished games of a session', () => {
  const st = computeStats([session('2026-10-01', OPEN_90, OPEN_90), session('2026-10-08', OPEN_90, SPARES_190, TURKEY_141, OPEN_90)]);
  eq(seriesScores(st).map((x) => x.score), [421]);
  eq(personalBests(st).series.score, 421);
});

test('scores by game number in a session', () => {
  const st = computeStats([session('2026-10-01', OPEN_90, SPARES_190, TURKEY_141), session('2026-10-08', OPEN_90, OPEN_90)]);
  eq(st.byGame.map((b) => [b.no, b.games, b.average]), [[1, 2, 90], [2, 2, 140], [3, 1, 141]]);
});

test('spare aim: 3-6-9 from the strike line, mirrored for lefties', () => {
  const line = { feet: 20, target: 10 };
  eq([spareAim([10], line, 'R').feet, spareAim([7], line, 'R').feet, spareAim([2, 4, 5, 8], line, 'R').feet], [32, 11, 17]);
  eq([spareAim([7], line, 'L').feet, spareAim([10], line, 'L').feet], [32, 11]);
  eq([spareAim([3, 6, 10], line, 'R').pin, spareAim([3, 6, 10], line, 'R').feet], [3, 24]);
  eq([keyPin([7, 10], 'R'), keyPin([7, 10], 'L')], [7, 10]);
  const edge = spareAim([10], { feet: 35, target: 15 }, 'R');
  eq([edge.feet, edge.target, edge.clamped], [39, 15, true]);
  eq([spareAim([1, 2, 4], null, 'R').feet, spareAim([1, 2, 4], null, 'R').target], [20, 10]);
});

test('leaves remember each time and the spare line that worked', () => {
  const f = (feet, made) => [{ standing: [10], feet: 20, target: 10 }, { standing: made ? [] : [10], feet, target: 10 }];
  const db = normalizeDB({ sessions: [{ id: 'a', date: '2026-10-01', games: [{ id: 'g', frames: [f(32, true), f(32, true), f(25, false)] }] }] });
  const [l] = computeStats(db.sessions).leaves;
  eq([l.count, l.made, l.chances, l.history.length], [3, 2, 3, 3]);
  eq(l.worked, { feet: 32, target: 10, n: 2, made: 2 });
});

test('tips name the leave you keep missing, with an aim', () => {
  const miss = [{ standing: [7], feet: 20, target: 10 }, { standing: [7] }];
  const db = normalizeDB({ sessions: [{ id: 'a', date: '2026-10-01', games: [{ id: 'g', frames: [miss, miss, miss, miss] }] }] });
  const tip = tips(computeStats(db.sessions), 'R').find((t) => t.title.startsWith('The 7 '));
  eq(!!tip && tip.text.includes('board 11') && tip.basis.includes('4 tries'), true);
});

test('a first ball that misses every pin is not a spare leave', () => {
  const all = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10];
  const gutter = [{ standing: all, hit: 'gutter', feet: 20, target: 10 }, { standing: [1, 2, 4], feet: 30, target: 10 }];
  const strike = [{ standing: [], feet: 20, target: 10 }];
  const of = (frames) => normalizeDB({ sessions: [{ id: 'a', date: '2026-10-01', games: [{ id: 'g', frames }] }] }).sessions;
  const sessions = of([gutter, gutter, gutter, gutter, strike, strike]);
  const st = computeStats(sessions);
  eq([st.leaves.length, st.noPins, st.gutters, st.leaveCount], [0, 4, 4, 0]);
  const list = tips(st, 'R');
  eq([list[0].title, list[0].text.startsWith('4 of your 6 first balls knocked down no pins (4 in the gutter).'), list.some((t) => t.title.includes('keeps getting away'))],
    ['Balls that miss all the pins', true, false]);
  // Entered by its count of 0, it counts too (with no gutter said).
  const byCount = computeStats(of(countGame([0, 3, 0, 3, 0, 3, 10])));
  eq([byCount.noPins, byCount.gutters, tips(byCount, 'R')[0].text.includes('gutter)')], [3, 0, false]);
  // The second ball at a full rack is no try at the 1-2-4: the aim doesn't learn from it.
  const aim = spareAimFor([1, 2, 4], sessions, [], 'R');
  const plain = spareAimFor([1, 2, 4], of([strike, strike]), [], 'R');
  eq([aim.feet, aim.learned], [plain.feet, plain.learned]);
});

test('the coach sees gutter balls during a game', () => {
  const all = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10];
  const gutter = [{ standing: all, hit: 'gutter', feet: 20, target: 10 }, { standing: [1, 2, 4] }];
  const strike = [{ standing: [], feet: 20, target: 10 }];
  const db = normalizeDB({ sessions: [{ id: 's', date: '2026-10-01', games: [{ id: 'g', frames: [strike, gutter, gutter] }] }] });
  const r = gameRead(db.sessions[0].games[0], db.sessions[0], db);
  eq([r.moves[0].title, r.moves[0].basis], ['Gutter balls', 'From your last 3 first balls: 2 knocked down no pins.']);
  // A missed-arrow tag doesn't make it a light or high hit.
  eq(ballRead({ standing: all, tags: ['Missed right'] }, 'R'), 'nopins');
});

test('Work on and the spares answer name the same leave', () => {
  const miss = (pins) => [{ standing: pins, feet: 20, target: 10 }, { standing: pins }];
  const made = (pins) => [{ standing: pins, feet: 20, target: 10 }, { standing: [] }];
  // The 7: made 1 of 4. The 10: missed 3 of 3, but 3 tries aren't enough to say.
  const frames = [miss([7]), miss([7]), miss([7]), made([7]), miss([10]), miss([10]), miss([10]), made([3]), made([3]), miss([5])];
  const db = normalizeDB({ sessions: [{ id: 'a', date: '2026-10-01', games: [{ id: 'g', frames }] }] });
  const ctx = coachContext(db, '2026-10-02');
  const work = answer('workon', db, ctx).find((t) => t.title.includes('keeps getting away'));
  const spares = answer('spares', db, ctx).find((t) => t.title.startsWith('Work on'));
  eq([work?.title, spares?.title], ['The 7 keeps getting away', 'Work on the 7 pin']);
});

test('carry counts what pocket hits left', () => {
  const pocket = (standing) => [{ standing, hit: 'pocket' }, ...(standing.length ? [{ standing: [] }] : [])];
  const frames = [pocket([]), pocket([10]), pocket([10]), pocket([4]), [{ standing: [7], hit: 'high' }, { standing: [] }]];
  const db = normalizeDB({ sessions: [{ id: 'a', date: '2026-10-01', games: [{ id: 'g', frames }] }] });
  const { carry } = computeStats(db.sessions);
  eq([carry.pocket, carry.strikes], [4, 1]);
  eq(carry.leaves.map((l) => [l.pins.join('-'), l.n]), [['10', 2], ['4', 1]]);
});

test('carry notes are mirrored for left-handers', () => {
  eq(carryNote([10], 'R').label, 'Weak hit');
  eq(carryNote([7], 'L').label, 'Weak hit');
  eq(carryNote([10], 'R').text.includes('2 boards left'), true);
  eq(carryNote([7], 'L').text.includes('2 boards right'), true);
  eq([carryNote([4], 'R').label, carryNote([6], 'L').label], ['Too strong', 'Too strong']);
  eq([carryNote([7], 'R').fix, carryNote([10], 'L').fix], [false, false]);
  eq(carryNote([2, 8], 'R'), null);
});

test('a tip names the pin your pocket hits keep leaving', () => {
  const pocket = (standing) => [{ standing, hit: 'pocket' }, ...(standing.length ? [{ standing: [] }] : [])];
  const frames = [pocket([]), pocket([]), pocket([]), pocket([]), pocket([10]), pocket([10]), pocket([10]), pocket([10]), pocket([9]), pocket([5])];
  const db = normalizeDB({ sessions: [{ id: 'a', date: '2026-10-01', games: [{ id: 'g', frames }] }] });
  const tip = tips(computeStats(db.sessions), 'R').find((t) => t.title.startsWith('Pocket hits leaving'));
  eq(!!tip && tip.title.endsWith('the 10') && tip.text.includes('4 of 10'), true);
});

test('moves: a kept feet change counts, a one-off board or arrow change does not', () => {
  // First balls by feet board (and arrow); every ball is a strike unless it leaves the 10.
  const ball = (feet, target, strike = false) => (strike ? [{ standing: [], feet, target }] : [{ standing: [10], feet, target }, { standing: [] }]);
  const frames = [
    ball(20, 10), ball(20, 10), ball(23, 10), ball(20, 12), // a one-off board 23, then an arrow-only change
    ball(22, 11, true), ball(22, 11, true), ball(22, 11), ball(22, 11, true), ball(22, 11, true), ball(22, 11, true),
  ];
  const db = normalizeDB({ sessions: [{ id: 'a', date: '2026-10-01', games: [{ id: 'g', frames }] }] });
  const moves = sessionMoves(db.sessions[0]);
  eq(moves.map((m) => [m.gameNo, m.frame, m.from, m.to]), [[1, 4, 20, 22]]);
  const [m] = moves;
  eq([m.before.n, m.before.strikes, m.after.n, m.after.strikes, m.before.arrow, m.after.arrow], [4, 0, 6, 5, 10, 11]);
});

test('moves need 3 first balls on each side', () => {
  const ball = (feet) => [{ standing: [10], feet, target: 10 }, { standing: [] }];
  const db = normalizeDB({ sessions: [{ id: 'a', date: '2026-10-01', games: [{ id: 'g', frames: [ball(20), ball(20), ball(22), ball(22), ball(22)] }] }] });
  eq(sessionMoves(db.sessions[0]), []);
});

test('feel tags track how first balls turned out', () => {
  const ball = (standing, tags) => [{ standing, tags }, ...(standing.length ? [{ standing: [] }] : [])];
  const db = normalizeDB({ sessions: [{ id: 'a', date: '2026-10-01', games: [{ id: 'g', frames: [ball([], ['Felt smooth']), ball([10], ['Rushed']), ball([7], ['Rushed'])] }] }] });
  const st = computeStats(db.sessions);
  eq(st.feel.map((f) => [f.tag, f.n, f.firstN, f.strikes]), [['Rushed', 2, 2, 0], ['Felt smooth', 1, 1, 1]]);
});

test('goals are measured over the last 10 games', () => {
  const [spares, opens] = goalStatus([session('2026-10-01', OPEN_90, OPEN_90, SPARES_190)], [{ key: 'spares', target: 30 }, { key: 'opens', target: 6 }]);
  eq([spares.value, spares.met, spares.progress, opens.value, opens.met], [33, true, 1, 6.7, false]);
  eq(Math.round(opens.progress * 100), 90);
  eq(goalStatus([session('2026-10-01', OPEN_90)], [{ key: 'average', target: 100 }])[0].value, null);
  const many = [session('2026-10-01', ...Array(5).fill(OPEN_90)), session('2026-10-08', ...Array(10).fill(SPARES_190))];
  eq(goalStatus(many, [{ key: 'average', target: 190 }])[0].met, true);
  // Leaving out the newest game shows where you stood before it.
  const last = many[1].games.at(-1);
  eq(goalStatus(many, [{ key: 'average', target: 190 }], last)[0].value, 180);
});

test('a goal is credited only to the game that got you there', () => {
  const s = session('2026-10-01', OPEN_90, OPEN_90, OPEN_90, SPARES_190);
  const last = s.games.at(-1);
  // Average 90 → 115 with the last game: an "at least 100" goal is crossed by it.
  eq(goalsCrossed([s], [{ key: 'average', target: 100 }], last).map((g) => g.key), ['average']);
  // Already beating an "at most 10 open frames" goal before it: not credited.
  eq(goalsCrossed([s], [{ key: 'opens', target: 10 }], last), []);
  // Not reached even after it.
  eq(goalsCrossed([s], [{ key: 'average', target: 200 }], last), []);
  eq(goalText({ key: 'opens', target: 2.5 }), 'Open frames a game at most 2.5');
});

test('score with every spare made', () => {
  eq(scoreWithSpares(game(OPEN_90)), 190);
  eq(scoreWithSpares(game(SPARES_190)), 190);
  eq(scoreWithSpares(game(Array(12).fill(10))), 300);
  // Strikes, then X 7-2 in the 10th (286): the 2 becomes the spare.
  eq([scoreGame(game([...Array(10).fill(10), 7, 2])).total, scoreWithSpares(game([...Array(10).fill(10), 7, 2]))], [286, 287]);
});

test('series, empty leaves and plurals', () => {
  eq([seriesOf(session('2026-10-01', OPEN_90, OPEN_90)), seriesOf(session('2026-10-01', OPEN_90, OPEN_90, SPARES_190, OPEN_90))], [null, 370]);
  eq([keyPin([], 'R'), spareAim([], null, 'R')], [null, null]);
  eq([plural(1, 'game'), plural(3, 'game'), plural(1, 'try', 'tries'), plural(0, 'try', 'tries')], ['1 game', '3 games', '1 try', '0 tries']);
});

test('arrow accuracy counts first balls only', () => {
  const frame = (tags) => [{ standing: [10], tags }, { standing: [], tags: ['Missed left'] }];
  const db = normalizeDB({ sessions: [{ id: 'a', date: '2026-10-01', games: [{ id: 'g', frames: [frame(['Hit my arrow']), frame(['Hit my arrow'])] }] }] });
  const { accuracy } = computeStats(db.sessions);
  eq([accuracy.arrowHit, accuracy.arrowMiss], [2, 0]);
});

test('restore drops a goal credit pointing at a missing game', () => {
  const db = normalizeDB({
    sessions: [{ id: 'a', date: '2026-10-01', games: [{ id: 'g1', frames: [] }] }],
    settings: { goals: [{ key: 'spares', target: 50, reachedGame: 'g1', reachedOn: '2026-10-01' }, { key: 'average', target: 150, reachedGame: 'gone', reachedOn: '2026-10-01' }] },
  });
  eq(db.settings.goals.map((g) => [g.key, g.reachedGame]), [['spares', 'g1'], ['average', null]]);
});

test('restore keeps valid practice tries, goals and what to log', () => {
  const db = normalizeDB({
    sessions: [],
    practice: [{ leave: [10, 10, 11], made: true, feet: 32 }, { leave: [] }, 'x'],
    settings: { quick: true, goals: [{ key: 'spares', target: 60 }, { key: 'spares', target: 70 }, { key: 'nope', target: 1 }, { key: 'average', target: 999 }] },
  });
  eq(db.practice.map((p) => [p.leave, p.made, p.feet, p.target]), [[[10], true, 32, null]]);
  eq(db.settings.goals.map((g) => [g.key, g.target, g.reachedOn]), [['spares', 60, null]]);
  // Old quick mode on → Pins only; off or missing → Feet & arrow. A saved level is kept, a bad one isn't.
  const log = (settings) => normalizeDB({ sessions: [], settings }).settings.log;
  eq([db.settings.log, log({ quick: false }), log(undefined), log({ log: 'all' }), log({ log: 'nope', quick: true })],
    ['pins', 'line', 'line', 'all', 'pins']);
});

test('the spare aim moves toward what works for you', () => {
  const aim = spareAim([10], { feet: 20, target: 10 }, 'R'); // feet 32
  const miss = (way, offset = 0) => ({ offset, made: false, miss: way });
  const made = (offset = 0) => ({ offset, made: true, miss: null });
  const four = (t) => [t, t, t, t];
  // Missing left: move the feet left, a higher board for a right-hander, a lower one for a lefty.
  eq(adjustAim(aim, four(miss('left')), 'R').feet, 33);
  const lefty = spareAim([7], { feet: 20, target: 10 }, 'L');
  eq(adjustAim(lefty, four(miss('left')), 'L').feet, lefty.feet - 1);
  // Makes 2 boards from the aim pull it there; never more than 2 boards.
  eq(adjustAim(aim, four(made(2)), 'R').feet, 34);
  eq(adjustAim(aim, four(made(5)), 'R').feet, 34);
  // Misses both ways, or too few tries that say something, leave it alone.
  eq(adjustAim(aim, [miss('left'), miss('right'), miss('left'), miss('right')], 'R'), aim);
  eq(adjustAim(aim, [miss('left'), miss('left'), miss('left'), miss(null), { offset: null, made: true }], 'R'), aim);
  // Only the last 8 count, so old misses are forgotten once you make it.
  eq(adjustAim(aim, [...Array(8).fill(miss('right')), ...Array(8).fill(made())], 'R'), aim);
  const moved = adjustAim(aim, [made(), miss('left'), miss('left'), miss('left')], 'R');
  eq([moved.feet, moved.base, moved.learned], [33, 32, { n: 4, made: 1, left: 3, right: 0, dir: 'left' }]);
  const why = aimText(moved);
  if (!why.includes('(board 20 → 32)') || !why.includes('Moved 1 board left from there (board 32 → 33), from your last 4 tries at this pin: 1 made, 3 missed left.')) throw new Error(why);
});

test('spareAimFor learns from game spares and practice', () => {
  // The 10 pin left four times from feet 20, and the spare missed left from the 3-6-9 board 32.
  const frame = [{ standing: [10], feet: 20, target: 10, tags: [] }, { standing: [10], feet: 32, target: 10, tags: ['Missed left'] }];
  const sessions = [{ date: '2026-10-01', center: 'X', games: [{ frames: [frame, frame, frame, frame, [], [], [], [], [], []], done: false }] }];
  eq(spareAimFor([10], sessions, [], 'R').feet, 33);
  // The 6-10's key pin is the 6, so tries at the 10 pin don't move its aim.
  eq(spareAimFor([6, 10], sessions, [], 'R').learned, undefined);
  // Practice tries count too: four makes from board 34 with no games.
  const practice = Array.from({ length: 4 }, () => ({ date: '2026-10-02', leave: [10], made: true, miss: null, feet: 34, target: 10 }));
  eq(spareAimFor([10], [], practice, 'R').feet, 34);
});

test('lane notes: one per center and lane, known problems only', () => {
  const db = normalizeDB({
    sessions: [],
    practice: [{ leave: [10], made: true, miss: 'left' }, { leave: [10], miss: 'up' }, { leave: [10], miss: 'right' }],
    laneNotes: [
      { center: 'Strike Zone', lane: '07', verdict: 'avoid', tags: ['Ball return', 'Haunted'], text: 'jams', date: '2026-10-01' },
      { center: 'strike zone ', lane: '7', verdict: 'good', tags: ['Oily'], text: 'fixed', date: '2026-10-20' },
      { center: 'Strike Zone', lane: '  ', verdict: 'avoid' }, // no lane: about the whole alley
      { center: '', lane: '', verdict: 'avoid' }, // no lane and no center: dropped
      { center: 'Strike Zone', lane: '12', verdict: 'maybe', tags: 'Oily' },
      'x',
    ],
  });
  eq(db.practice.map((p) => p.miss), [null, null, 'right']);
  eq(db.laneNotes.map((n) => [n.center, n.lane, n.verdict, n.tags, n.text]),
    [['strike zone', '7', 'good', ['Oily'], 'fixed'], ['Strike Zone', '', 'avoid', [], ''], ['Strike Zone', '12', null, [], '']]);
  eq(findNote(db.laneNotes, 'STRIKE ZONE', '007')?.text, 'fixed');
  eq(alleyNote(db.laneNotes, 'strike zone')?.verdict, 'avoid');
  eq(alleyNote(db.laneNotes, ''), null);
  // Saving a lane that has a note replaces it; Avoid lanes come first.
  saveNote(db.laneNotes, { center: 'Strike Zone', lane: '12', verdict: 'avoid', tags: ['Pinsetter'], text: ' stuck ' });
  saveNote(db.laneNotes, { center: 'Strike Zone', lane: '3', verdict: 'avoid' });
  eq(db.laneNotes.length, 4);
  eq(notesAt(db.laneNotes, 'Strike Zone').map((n) => n.lane), ['3', '12', '7']);
  eq(findNote(db.laneNotes, 'Strike Zone', '12').text, 'stuck');
  eq(laneWarning(db.laneNotes, 'strike zone'), 'Avoid this alley · Avoid lanes 3, 12 here · Good: 7');
  eq(laneWarning(db.laneNotes, 'Elsewhere'), '');
  eq([hasAvoid(db.laneNotes, 'Strike Zone'), hasAvoid(db.laneNotes, 'Elsewhere')], [true, false]);
});

test('the coach reads a leave as a light or high hit', () => {
  const read = (keys, hand) => keys.map((k) => leaveRead(k.split('-').map(Number), hand));
  eq(read(['2-4-5', '1-2-4-7', '2-8', '4-6', '4-9', '7-10', '1-3-6-10', '10', '6-10', '5'], 'R'),
    ['light', 'light', 'light', 'high', 'high', 'high', 'high', null, null, null]);
  // Lefties leave the mirror image: the 3-5-6 is their light leave.
  eq(read(['3-5-6', '1-3-6-10', '4-6', '7'], 'L'), ['light', 'light', 'high', null]);
  // A recorded pin hit counts first, then a missed-arrow tag, then the leave.
  eq(ballRead({ standing: [2, 4, 5], hit: 'high', tags: [] }, 'R'), 'high');
  eq(ballRead({ standing: [2, 4, 5], tags: ['Missed left'] }, 'R'), 'high');
  eq(ballRead({ standing: [2, 4, 5], tags: ['Missed left'] }, 'L'), 'light');
  eq(ballRead({ standing: [], tags: [] }, 'R'), 'strike');
});

test('the coach reads the game you are in', () => {
  const strike = [{ standing: [], feet: 20, target: 10 }];
  const light = [{ standing: [2, 4, 5], feet: 20, target: 10 }, { standing: [] }];
  const high = [{ standing: [4, 6], feet: 20, target: 10 }, { standing: [] }];
  const one = (frames, hand = 'R', tags = []) => {
    const db = normalizeDB({ sessions: [{ id: 's', date: '2026-10-01', games: [{ id: 'g', frames }] }], settings: { hand } });
    db.sessions[0].games[0].frames.forEach((f) => f[0] && (f[0].tags = tags));
    return gameRead(db.sessions[0].games[0], db.sessions[0], db);
  };
  // Two light hits: move the feet 2 boards toward the hand side, a lower board for either hand.
  const r = one([light, light]);
  eq([r.moves[0].title, r.moves[0].text.includes('(feet 20 → 18, keep arrow 10)')], ['Hitting light', true]);
  const l = one([[{ ...light[0], standing: [3, 5, 6] }, light[1]], [{ ...light[0], standing: [3, 5, 6] }, light[1]]], 'L');
  eq([l.moves[0].text.includes('2 boards left'), l.moves[0].text.includes('20 → 18')], [true, true]);
  // A missed-left tag on those same balls says high instead: feet the other way.
  eq(one([light, light], 'R', ['Missed left']).moves[0].text.includes('(feet 20 → 22, keep arrow 10)'), true);
  // Striking, then high hits: the lane is changing, so move feet 2 and arrow 1.
  const t = one([strike, strike, strike, high, high]);
  eq([t.moves[0].title, t.moves[0].text.includes('(feet 20 → 22, arrow 10 → 11)')], ['The lane is changing', true]);
  eq(one([strike, strike, strike]).moves[0].title, 'Keep doing that');
  // One ball is not a pattern: no move, just where the game stands (a spare counts once the next ball is in).
  const c = one([light]);
  eq([c.moves.length, c.summary.title], [0, 'Through 1 frame: 0']);
});

test('the coach knows when it is: before, during or after', () => {
  const perfect = [...Array(9).fill([{ standing: [] }]), [{ standing: [] }, { standing: [] }, { standing: [] }]];
  const done = normalizeDB({ sessions: [{ id: 's', date: '2026-11-04', center: 'X', games: [{ id: 'g', frames: perfect }] }], settings: { last: { center: 'X' } } });
  eq(coachContext(done, '2026-11-04').when, 'after');
  eq([coachContext(done, '2026-11-05').when, coachContext(done, '2026-11-05').center], ['before', 'X']);
  const open = normalizeDB({ sessions: [{ id: 's', date: '2026-11-04', games: [{ id: 'g', frames: perfect }, { id: 'h', frames: [] }] }] });
  eq(coachContext(open, '2026-11-04').game.id, 'h');
  // With nothing logged: the basics, and questions that don't need data.
  const empty = normalizeDB({ sessions: [] });
  eq(brief(empty, '')[0].title, 'Welcome! Let\'s find your line');
  eq(questions(empty, coachContext(empty)).map((q) => q.key), ['speed', 'findline', 'arrows']);
  eq(answer('speed', empty, coachContext(empty))[0].title, 'Log a few speeds first');
});

// ---------- Months, lifetime and milestones ----------

// A finished game from pin counts, with its score.
function done(id, rolls) {
  const frames = game(rolls);
  return { id, frames, done: true, score: scoreGame(frames).total };
}
const turkeyThenNines = done('a', [10, 10, 10, ...Array(7).fill([9, 0]).flat()]); // 141
const perfect = done('b', Array(12).fill(10)); // 300
const allSpares = done('c', [...Array(10).fill([9, 1]).flat(), 9]); // 190
const gutters = done('d', Array(20).fill(0)); // 0
const lifeSessions = [
  { id: 's1', date: '2026-09-03', center: 'North', ball: 'Blue', games: [turkeyThenNines] },
  { id: 's2', date: '2026-10-05', center: 'South', ball: 'Blue', games: [perfect, allSpares, gutters] },
];

test('milestones: each one is reached by the first game that gets there', () => {
  eq([turkeyThenNines.score, perfect.score, allSpares.score, gutters.score], [141, 300, 190, 0]);
  const list = milestones(lifeSessions);
  const at = (key) => list.find((m) => m.key === key).done?.gid ?? null;
  eq([at('games1'), at('high100'), at('high150'), at('high300'), at('streak2'), at('streak3'), at('streak6'), at('clean1')],
    ['a', 'a', 'b', 'b', 'a', 'a', 'b', 'b']);
  eq(list.find((m) => m.key === 'games1').done.date, '2026-09-03');
  // A series counts once a session has 3 finished games: 300 + 190 + 0.
  eq([at('series450'), at('series500')], ['d', null]);
  eq([at('games10'), at('strikes50'), at('split1')], [null, null, null]);
  eq(milestoneProgress(list.find((m) => m.key === 'games10')), '4/10');
  eq(milestoneProgress(list.find((m) => m.key === 'series500')), 'your best is 490');
});

test('milestones: a game shows the highest of each group; next up is closest first', () => {
  const list = milestones(lifeSessions);
  eq(milestonesForGame(list, 'a').map((m) => m.label), ['First game', 'First 100 game', 'First turkey']);
  eq(milestonesForGame(list, 'b').map((m) => m.label), ['Perfect game (300)', '6 strikes in a row', 'Clean game (no open frames)']);
  eq(milestonesForGame(list, 'c'), []);
  eq(nextMilestones(list).map((m) => m.key), ['series500', 'games10', 'strikes50']);
});

test('milestones: a split picked up counts; moving games changes which game reached it', () => {
  const split = done('e', [8, 2, ...Array(18).fill(0)]);
  split.frames[0] = [{ standing: [7, 10] }, { standing: [] }];
  eq(milestones([{ id: 's', date: '2026-09-01', games: [split] }]).find((m) => m.key === 'split1').done.gid, 'e');
  // Same games, the October session moved before September: the 300 is now the first game.
  const moved = [{ ...lifeSessions[1], date: '2026-08-01' }, lifeSessions[0]];
  eq(milestones(moved).find((m) => m.key === 'games1').done.gid, 'b');
});

test('lifetime totals and score spread', () => {
  const t = lifetimeTotals(computeStats(lifeSessions));
  eq([t.games, t.sessions, t.days, t.pins, t.turkeys, t.cleanGames, t.over200, t.highSeries, t.firstDate],
    [4, 2, 2, 631, 2, 2, 1, 490, '2026-09-03']);
  eq(t.centers, [{ name: 'South', games: 3 }, { name: 'North', games: 1 }]);
  eq(t.balls, [{ name: 'Blue', games: 4 }]);
  const spread = scoreSpread({ games: [99, 100, 149, 150, 199, 200, 250].map((score) => ({ game: { score } })) });
  eq(spread.rows.map((r) => r.value), [1, 1, 1, 1, 1, 1, 1]);
  eq([spread.pct150, spread.pct200], [57, 29]);
});

test('finished games come oldest first, in session order, without games in progress', () => {
  const open = { id: 'x', frames: game([]), done: false, score: 0 };
  const list = finishedGames([{ ...lifeSessions[1], games: [perfect, open, allSpares] }, lifeSessions[0]]);
  eq(list.map((g) => [g.game.id, g.number]), [['a', 1], ['b', 1], ['c', 3]]);
});

test('monthly stats group by calendar month, oldest first', () => {
  const months = monthlyStats([...lifeSessions, { id: 's3', date: '2026-10-20', games: [{ id: 'x', frames: game([]), done: false, score: 0 }] }]);
  eq(months.map((m) => [m.key, m.st.games.length, m.days]), [['2026-09', 1, 1], ['2026-10', 3, 1]]);
});

// ---------- Spare breakdown, what missed spares cost, swing, strike chains, league ----------

// One finished game from frames of standing pins, e.g. [{ standing: [5] }, { standing: [] }].
function framesGame(id, frames) {
  return { id, frames, done: true, score: scoreGame(frames).total };
}
const X = [{ standing: [] }];
const spareMix = framesGame('mix', [
  [{ standing: [5] }, { standing: [] }],        // a single pin, made
  [{ standing: [7, 10] }, { standing: [7] }],   // a split, missed
  [{ standing: [2, 4] }, { standing: [] }],     // two pins, made
  [{ standing: [3, 6] }, { standing: [6] }],    // two pins, missed
  X, X, X, X, X,
  [{ standing: [] }, { standing: [] }, { standing: [] }],
]);
const mixSessions = [{ id: 'm', date: '2026-09-01', games: [spareMix] }];

test('spares split into single-pin, multi-pin and splits', () => {
  const st = computeStats(mixSessions);
  eq([st.spareChances, st.sparesMade], [4, 2]);
  eq([st.singleChances, st.singleMade, st.multiChances, st.multiMade, st.splitChances, st.splitMade], [1, 1, 2, 1, 1, 0]);
});

test('what missed spares cost, all of them and single pins only', () => {
  // Only the split and the 3-6 were missed, so making single pins changes nothing.
  eq(scoreWithSpares(spareMix.frames, { singlesOnly: true }), spareMix.score);
  const lost = sparePinsLost(computeStats(mixSessions));
  eq([lost.all, lost.singles], [scoreWithSpares(spareMix.frames) - spareMix.score, 0]);
  eq(lost.all > 0, true);
  eq(sparePinsLost(computeStats([])), null);
});

test('score swing is the standard deviation, from 5 games', () => {
  const of = (scores) => ({ games: scores.map((score) => ({ game: { score } })) });
  eq(scoreSwing(of([100, 120, 140, 160])), null);
  // Mean 140; the deviation is the square root of 800, about 28; 120, 140 and 160 are within it.
  eq(scoreSwing(of([100, 120, 140, 160, 180])), { sd: 28, within: 3, games: 5 });
  eq(rollingAverage([1, 2, 3, 4, 5, 6], 5), [null, null, null, null, 3, 4]);
});

test('strike chains: strikes after strikes, after anything else, and the 10th frame', () => {
  const c = strikeChains(computeStats(lifeSessions));
  // The 300 has 11 strikes after a strike. The 141 (X X X then 9s) has 2 of 3 after a strike
  // and 0 of 6 after a 9. The 190 (all 9 spares) has 0 of 10, the gutter game 0 of 9.
  eq([c.afterStrike.n, c.afterStrike.strikes], [14, 13]);
  eq([c.afterOther.n, c.afterOther.strikes], [6 + 10 + 9, 0]);
  // 10th frames: the 300 and the 190 have a mark; the 141 and the gutter game don't.
  eq([c.tenth.n, c.tenth.marks], [4, 2]);
});

test('league average and handicap going into a night', () => {
  const g = (id, score) => ({ id, frames: [], done: true, score });
  const league = { ...LEAGUE_DEFAULTS, on: true }; // 90% of 220
  const s1 = { id: 's1', date: '2026-09-01', league: true, games: [g('a', 150), g('b', 160)] };
  const s2 = { id: 's2', date: '2026-09-08', league: true, games: [g('c', 171)] };
  const s3 = { id: 's3', date: '2026-09-15', league: false, games: [g('d', 250)] };
  const s4 = { id: 's4', date: '2026-09-22', league: true, games: [g('e', 200)] };
  const all = [s1, s2, s3, s4];
  // Before s4: 150, 160 and 171 (not the 250 from a non-league night), 160.33 rounded down.
  eq(leagueStanding(all, league, s4), { average: 160, typed: false, games: 3, handicap: 54 });
  // Before s2 there are only 2 league games: no handicap yet.
  eq(leagueStanding(all, league, s2), { average: null, typed: false, games: 2, handicap: null });
  // Now (after s4): 150, 160, 171, 200 → 170.25 → 170; (220 - 170) × 90% = 45.
  eq(leagueStanding(all, league).handicap, 45);
  // A season start leaves out the games before it.
  eq(leagueStanding(all, { ...league, seasonStart: '2026-09-05' }, s4).games, 1);
  // A typed book average wins, and a handicap is never negative.
  eq(leagueStanding(all, { ...league, average: 230 }, s2), { average: 230, typed: true, games: 2, handicap: 0 });
  eq(leagueStanding(all, { ...league, pct: 100, base: 200 }, s4).handicap, 40);
  // A typed average stands in only until 9 league games are logged; then your own games count.
  const nine = [{ id: 'n', date: '2026-09-01', league: true, games: Array.from({ length: 9 }, (_, i) => g(`n${i}`, 150)) }];
  eq(leagueStanding(nine, { ...league, average: 230 }), { average: 150, typed: false, games: 9, handicap: 63 });
  eq(leagueStanding([{ ...nine[0], games: nine[0].games.slice(0, 8) }], { ...league, average: 230 }).typed, true);
});

test('league settings and league nights load with safe defaults', () => {
  const old = normalizeDB({ sessions: [{ id: 'a', date: '2026-01-01', games: [] }] });
  eq([old.sessions[0].league, old.settings.league, old.settings.last.league], [false, LEAGUE_DEFAULTS, false]);
  const odd = normalizeDB({
    sessions: [{ id: 'a', date: '2026-01-01', league: 'yes', games: [] }],
    settings: { league: { on: true, base: 999, pct: 90, seasonStart: 'soon', average: 168 }, last: { league: true } },
  });
  eq([odd.sessions[0].league, odd.settings.league, odd.settings.last.league],
    [false, { on: true, base: 220, pct: 90, seasonStart: null, average: 168 }, true]);
});

test('"What\'s new" shows the newest notes up to the installed version', () => {
  const newest = notesFor('v99991231-2359').version;
  eq(notesFor(newest).version, newest);
  // A fix published without notes shows the release before it, never a 'next' entry.
  eq(notesFor(newest.replace(/\d{4}$/, '9999')).version, newest);
  eq(notesFor('v20000101-0000'), null);
});

test('a fixed ball keeps the rest of its frame when it can', () => {
  const b = (...standing) => ({ standing });
  const lengths = (f, shots) => { const r = repairFrame(f, shots); return [r.shots.length, r.dropped, frameDone(f, r.shots)]; };
  eq(lengths(0, [b(10)]), [1, 0, false]); // a strike made a 9: it needs its 2nd ball
  eq(lengths(0, [b(), b()]), [1, 1, true]); // a 9 made a strike: the 2nd ball goes
  eq(lengths(0, [b(7, 10), b(10)]), [2, 0, true]); // unchanged
  eq(lengths(0, [b(4, 7), b(10)]), [1, 1, false]); // the 2nd ball no longer fits: enter it again
  eq(lengths(9, [b(5), b(), b()]), [3, 0, true]); // 10th: X X X made 9 / X keeps all three
  eq(lengths(9, [b(5), b(5), b()]), [2, 1, true]); // 10th: the spare became an open frame, no bonus ball
  eq(lengths(9, [b(1, 2), b()]), [2, 0, false]); // 10th: an open frame made a spare needs its bonus ball
});

test('frame by frame counts strikes and open frames in each frame', () => {
  // A strike in frame 1, a spare in frame 2, an open frame 3, then 9-pin frames and a 10th of three strikes.
  const frames = game([10, 9, 1, 5, 3, ...Array(6).fill([9, 0]).flat(), 10, 10, 10]);
  const rows = frameMap(computeStats([{ id: 'f', date: '2026-09-01', games: [{ id: 'f1', frames, done: true, score: scoreGame(frames).total }] }]));
  eq(rows.length, 10);
  eq([rows[0].strikes, rows[0].opens], [1, 0]);
  eq([rows[1].strikes, rows[1].opens], [0, 0]);
  eq([rows[2].strikes, rows[2].opens], [0, 1]);
  eq([rows[9].strikes, rows[9].opens, rows[9].n], [1, 0, 1]);
  eq(frameTrend(rows), null); // one game says nothing yet
  // 20 games that strike in frames 1-3 and leave the rest open: a fade, frames 1-3 better.
  const row = (frame, strikes, opens, n = 20) => ({ frame, n, strikes, opens });
  const fade = frameTrend([1, 2, 3].map((f) => row(f, 12, 2)).concat([4, 5, 6, 7, 8, 9, 10].map((f) => row(f, 2, 8))));
  eq([fade.trend, fade.early, fade.late], ['fade', 60, 10]);
  eq([fade.strikes[0], fade.strikes[9], fade.opens[0], fade.opens[9]], ['better', 'worse', 'better', null]);
  // The same games the other way round start slow; an even spread has no trend and no colors.
  eq(frameTrend([1, 2, 3].map((f) => row(f, 2, 6)).concat([4, 5, 6, 7, 8, 9, 10].map((f) => row(f, 8, 2)))).trend, 'slow');
  const even = frameTrend([1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((f) => row(f, 6, 5)));
  eq([even.trend, even.strikes.some(Boolean), even.opens.some(Boolean)], [null, false, false]);
  eq(frameTrend([1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((f) => row(f, 6, 5, 19))), null);
});

test('the shared picture says only what applies', () => {
  const stOf = (rolls) => {
    const frames = game(rolls);
    return { st: computeStats([{ id: 'p', date: '2026-09-01', games: [{ id: 'p1', frames, done: true, score: scoreGame(frames).total }] }]), score: scoreGame(frames).total };
  };
  const perfect = stOf(Array(12).fill(10));
  eq(gameSummaryLine(perfect.st, perfect.score), 'Perfect game!');
  // Strikes and spares, no open frame: no "0 open frames".
  const clean = stOf([10, 9, 1, ...Array(10).fill(10)]);
  eq(gameSummaryLine(clean.st, clean.score), '11 strikes · 1 of 1 spares · clean game');
  // 11 strikes and a 9 in the 10th: no spare chance, so nothing about spares.
  const nine = stOf([...Array(11).fill(10), 9]);
  eq(gameSummaryLine(nine.st, nine.score), '11 strikes · clean game');
  const open = stOf([10, 9, 0, 5, 5, ...Array(14).fill(4)]);
  eq(gameSummaryLine(open.st, open.score), '1 strike · 1 of 9 spares · 8 open frames');
});

// Once the app's storage has started, stats are kept until the next save.
test('stats are kept until the data changes', () => {
  const sessions = [{ id: 'c', date: '2026-09-01', games: [{ id: 'c1', frames: game(Array(12).fill(10)), done: true, score: 300 }] }];
  const before = computeStats(sessions);
  eq(computeStats(sessions) === before, false); // nothing is kept before storage starts
  dataChanged();
  const kept = computeStats(sessions);
  eq(computeStats(sessions) === kept, true);
  eq(computeStats([{ ...sessions[0] }]) === kept, true); // the same games, in a new list
  sessions[0].games[0].score = 290; // a ball changed: the games are not the same any more
  eq(computeStats(sessions) === kept, false);
  const now = computeStats(sessions);
  dataChanged();
  eq(computeStats(sessions) === now, false);
  stopCaching(); // so the tests after this one work everything out as before
  eq(computeStats(sessions) === computeStats(sessions), false);
});

test('saved data leaves out empty ball details and reads back the same', () => {
  const pinsOnly = game([7, 3, 10, 9, 0, ...Array(14).fill(4)]);
  const db = normalizeDB({
    settings: { goals: [{ key: 'spares', target: 60 }] },
    sessions: [{ id: 's1', date: '2026-09-01', center: 'Lanes', notes: '', games: [
      { id: 'g1', frames: pinsOnly },
      { id: 'g2', frames: game(Array(12).fill(10)).map((f) => f.map((x) => ({ ...x, feet: 20, target: 10, tags: ['Rushed'], note: 'ok' }))) },
    ] }],
    practice: [{ id: 'p1', date: '2026-09-01', leave: [10], made: false, miss: null, feet: null, target: null }],
  });
  const small = compactJSON(db);
  eq(normalizeDB(JSON.parse(small)), db);
  eq(small.length < JSON.stringify(db).length * 0.7, true);
  // Only a ball's details are left out: an empty session note and a practice try's null feet stay.
  eq(small.includes('"notes":""') && small.includes('"miss":null') && small.includes('"feet":20') && small.includes('"note":"ok"'), true);
});

// ---------- A final score typed in (Add a score) ----------

// A session on `date` whose games are final scores typed in, with no balls logged.
function typedSession(date, ...scores) {
  return normalizeDB({
    sessions: [{ id: `t${date.replace(/-/g, '')}`, date, games: scores.map((typed, i) => ({ id: `t${i}`, frames: [], typed })) }],
  }).sessions[0];
}
const normOne = (g) => normalizeDB({ sessions: [{ id: 'a', date: '2026-11-01', games: [{ id: 'g', ...g }] }] }).sessions[0].games[0];

test('a typed score finishes a game with no balls, or only some', () => {
  const [g] = typedSession('2026-11-01', 187).games;
  eq([g.done, g.score, g.typed, g.frames.length], [true, 187, 187, 10]);
  // Three strikes logged, then the score typed: the balls stay.
  const some = normOne({ frames: game([10, 10, 10]), typed: 200 });
  eq([some.done, some.score, some.frames.slice(0, 4).map((f) => f.length)], [true, 200, [1, 1, 1, 0]]);
});

test('a typed score that cannot be right is dropped', () => {
  for (const typed of [301, -1, 187.5, '187', null]) {
    const g = normOne({ frames: [], typed });
    eq([g.done, g.score, 'typed' in g], [false, 0, false]);
  }
  // Below what the logged frames already add up to (X X X scores 30 in frame 1).
  eq([normOne({ frames: game([10, 10, 10]), typed: 29 }).done, normOne({ frames: game([10, 10, 10]), typed: 30 }).done], [false, true]);
  // Every ball is there: the score comes from the balls.
  const full = normOne({ frames: game(Array(12).fill(10)), typed: 250 });
  eq([full.score, 'typed' in full], [300, false]);
});

test('a typed score is saved and read back; other games carry no typed key', () => {
  const db = normalizeDB({ sessions: [{ id: 's', date: '2026-11-01', games: [{ id: 'a', frames: game(OPEN_90) }, { id: 'b', frames: [], typed: 187 }] }] });
  const small = compactJSON(db);
  eq(normalizeDB(JSON.parse(small)), db);
  eq(small.split('"typed"').length - 1, 1);
});

test('typed games count for scores, not for what needs every frame', () => {
  // Two logged games (90 with 10 open frames, 190 with none) and a typed 201.
  const st = computeStats([session('2026-11-01', OPEN_90, SPARES_190), typedSession('2026-11-02', 201)]);
  eq([st.games.length, st.high, Math.round(st.average), st.logged, st.opens, st.opensPerGame, st.frames], [3, 201, 160, 2, 10, 5, 30]);
  eq(personalBests(st).fewestOpens.opens, 0);
  // A typed game is never the fewest-opens game, and missed spares cost the same with or without it.
  eq(personalBests(computeStats([typedSession('2026-11-01', 250), session('2026-11-02', OPEN_90)])).fewestOpens.opens, 10);
  eq(sparePinsLost(computeStats([...mixSessions, typedSession('2026-11-03', 50)])), sparePinsLost(computeStats(mixSessions)));
});

test('stats for games with typed scores only', () => {
  const st = computeStats([typedSession('2026-11-01', 150, 201, 187)]);
  eq([st.games.length, st.high, st.firstBalls, st.firstBallAvg, st.logged, st.opensPerGame, st.frames], [3, 201, 0, null, 0, null, 30]);
  eq(sparePinsLost(st), null);
  const b = personalBests(st);
  eq([b.high.score, b.strikes.strikes, b.streak.streak, b.fewestOpens, b.series.score], [201, 0, 0, null, 538]);
  eq(frameMap(st).map((r) => r.n), Array(10).fill(0));
  eq(strikeChains(st).tenth.n, 0);
  const t = lifetimeTotals(st);
  eq([t.games, t.logged, t.frames, t.pins, t.cleanGames, t.turkeys, t.over200, t.highSeries], [3, 0, 30, 538, 0, 0, 1, 538]);
  eq(tips(st, 'R'), []);
});

test('balls logged before the score was typed still count as balls', () => {
  // Two strikes and a 7, then the score typed.
  const s = normalizeDB({ sessions: [{ id: 'a', date: '2026-11-01', games: [{ id: 'g', frames: game([10, 10, 7]), typed: 180 }] }] }).sessions[0];
  const st = computeStats([s]);
  eq([st.firstBalls, st.strikes, st.spareChances, st.opens, st.logged, st.opensPerGame], [3, 2, 0, 0, 0, null]);
  const m = gameMarks(s.games[0]);
  eq([m.strikes, m.streak, m.opens], [2, 2, null]);
  // Frame by frame is for whole games only.
  eq(frameMap(st)[0].n, 0);
});

test('a typed game reaches score milestones, never a clean game', () => {
  const list = milestones([typedSession('2026-11-01', 201)]);
  const at = (key) => list.find((m) => m.key === key).done?.gid ?? null;
  eq([at('games1'), at('high200'), at('clean1'), at('streak2')], ['t0', 't0', null, null]);
  eq(milestonesForGame(list, 't0').map((m) => m.label), ['First game', 'First 200 game']);
});

test('goals: open frames need logged games; a typed game is credited with the average goal only', () => {
  const [opens, average] = goalStatus([typedSession('2026-11-01', 150, 160, 170)], [{ key: 'opens', target: 3 }, { key: 'average', target: 150 }]);
  eq([opens.value, opens.met, average.value, average.met], [null, false, 160, true]);
  // An open 90, then nine games of spares. A typed 200 pushes the 90 out of the last 10 games:
  // spares go from 90% to 100% and the average from 180 to 191, but only the average is its doing.
  const logged = session('2026-11-01', OPEN_90, ...Array(9).fill(SPARES_190));
  const typed = typedSession('2026-11-02', 200);
  const goals = [{ key: 'spares', target: 95 }, { key: 'average', target: 185 }];
  eq(goalStatus([logged, typed], goals, typed.games[0]).map((s) => [s.value, s.met]), [[90, false], [180, false]]);
  eq(goalStatus([logged, typed], goals).map((s) => [s.value, s.met]), [[100, true], [191, true]]);
  eq(goalsCrossed([logged, typed], goals, typed.games[0]).map((g) => g.key), ['average']);
});

test('the coach says nothing about balls it never saw', () => {
  const day = typedSession('2026-11-03', 150, 160);
  const db = normalizeDB({ sessions: [] });
  db.sessions = [session('2026-11-01', OPEN_90, OPEN_90), day];
  const said = recap(db, day).map((i) => i.text).join(' ');
  eq([said.includes('2 games, average 155 (your usual: 90).'), /Strikes \d+%/.test(said), said.includes('No open frames')], [true, false, false]);
  // A day logged ball by ball still gets both.
  const clean = session('2026-11-04', SPARES_190);
  db.sessions = [db.sessions[0], clean];
  const logged = recap(db, clean).map((i) => i.text).join(' ');
  eq([logged.includes('Strikes 0% (usually 0%), spares 10 of 10'), logged.includes('No open frames.')], [true, true]);
  // Typed scores only: "Am I improving?" compares averages, and finding a line is still on offer.
  db.sessions = [typedSession('2026-11-01', 150, 160), typedSession('2026-11-02', 170, 180)];
  const improving = answer('improving', db, coachContext(db))[0].text;
  eq(improving, 'Your last 2 games average 175, against 155 in your first 2.');
  eq(questions(db, coachContext(db)).map((q) => q.key), ['speed', 'improving', 'workon', 'findline', 'arrows']);
  eq(brief(db, '')[0].title, 'Welcome! Let\'s find your line');
});

test('the most a game can still end on', () => {
  eq(maxScore(game([])), 300);
  eq(maxScore(game(Array(12).fill(10))), 300);
  // X X 9: the spare, then strikes to the end.
  eq(maxScore(game([10, 10, 9])), 279);
  // Nine open frames of nothing leave only the 10th: three strikes.
  eq(maxScore(game(Array(18).fill(0))), 30);
  eq(maxScore(game(OPEN_90)), 90);
});

test('a typed score above what the balls still allow is dropped', () => {
  const nineGutters = game(Array(18).fill(0));
  eq([normOne({ frames: nineGutters, typed: 31 }).done, normOne({ frames: nineGutters, typed: 30 }).done], [false, true]);
});

test('fixing a ball drops a later one whose rack changed', () => {
  const b = (...standing) => ({ standing });
  const fix = (was, now) => repairFrame(9, now, was).shots.length;
  // 10th: X 7 / with the 7 made a strike. The "/" was thrown at 3 pins, not ten: asked again.
  eq(fix([b(), b(1, 2, 3), b()], [b(), b(), b()]), 2);
  // X X X with the 2nd made a 9: the 3rd was thrown at ten pins, not one.
  eq(fix([b(), b(), b()], [b(), b(10), b()]), 2);
  // The same kind of rack: kept. X 7 / with the 7 made an 8; X X X with the 3rd made a 9.
  eq(fix([b(), b(1, 2, 3), b()], [b(), b(1, 2), b()]), 3);
  eq(fix([b(), b(), b()], [b(), b(), b(10)]), 3);
  // Without the frame as it was (a ball the fix asked for), only the pins are checked.
  eq(repairFrame(9, [b(), b(), b()]).shots.length, 3);
});

test('What to log: Frame scores is kept, and a saved Score only becomes it', () => {
  eq(normalizeDB({ sessions: [], settings: { log: 'frames' } }).settings.log, 'frames');
  eq(normalizeDB({ sessions: [], settings: { log: 'score' } }).settings.log, 'frames');
  eq(normalizeDB({ sessions: [], settings: { log: 'scores' } }).settings.log, 'line');
});

// ---------- A ball entered by its count (Frame scores, "Not sure which pins?") ----------

// Frames from pin counts like game(), but every ball entered by its count.
function countGame(rolls) {
  const frames = Array.from({ length: 10 }, () => []);
  for (const down of rolls) {
    const pos = nextShot(frames);
    const shots = frames[pos.frame];
    shots.push(countShot(pinsBefore(shots, pos.shot), down, leaveUnknown(shots, pos.shot)));
  }
  return frames;
}
const TEN = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10];

test('a ball by its count holds stand-in pins, marked unknown only where they are', () => {
  eq(countShot(TEN, 10), { standing: [] });
  eq(countShot(TEN, 7), { standing: [1, 2, 3], unknown: true });
  eq(countShot(TEN, 0), { standing: TEN }); // touched nothing: all ten are known
  eq(countShot([7, 10], 1), { standing: [7], unknown: true });
  eq(countShot([7, 10], 2), { standing: [] });
  // Thrown at pins nobody saw: whatever stays up is unknown, even all of them.
  eq(countShot([1, 2, 3], 2, true), { standing: [1], unknown: true });
  eq(countShot([1, 2, 3], 0, true), { standing: [1, 2, 3], unknown: true });
  eq(countShot([1, 2, 3], 3, true), { standing: [] });
});

test('a game by counts scores and marks like the same game by pins', () => {
  // X, 7/, 9-, -/, 8 1, X, X, 6 2, 7/, X 9 /
  const rolls = [10, 7, 3, 9, 0, 0, 10, 8, 1, 10, 10, 6, 2, 7, 3, 10, 9, 1];
  const byCount = countGame(rolls);
  eq([scoreGame(byCount).total, gameDone(byCount), maxScore(byCount)], [scoreGame(game(rolls)).total, true, scoreGame(game(rolls)).total]);
  eq(byCount.map(marks), game(rolls).map(marks));
});

test('restore keeps unknown where it means something', () => {
  const g = normOne({ frames: countGame([7, 2, 10, 9, 1]) });
  eq(g.frames.slice(0, 3).map((f) => f.map((s) => [s.standing.length, !!s.unknown])), [[[3, true], [1, true]], [[0, false]], [[1, true], [0, false]]]);
  // Saved and read back the same; a ball by pins carries no unknown key.
  const db = normalizeDB({ sessions: [{ id: 's', date: '2026-11-01', games: [{ id: 'a', frames: countGame([7, 2, 10]) }, { id: 'b', frames: game([7, 2, 10]) }] }] });
  eq(normalizeDB(JSON.parse(compactJSON(db))), db);
  eq(compactJSON(db).split('"unknown"').length - 1, 2);
  // "All still up" is known; a ball after an unknown leave keeps its own pins when they were seen.
  const odd = normOne({ frames: [[{ standing: TEN, unknown: true }, { standing: [] }], [{ standing: [1, 2, 3], unknown: true }, { standing: [1] }]] });
  eq(odd.frames.slice(0, 2).map((f) => f.map((s) => !!s.unknown)), [[false, false], [true, false]]);
});

test('pins seen after the next ball are told to the ball entered by its count', () => {
  const seven = { ...countShot(TEN, 7), feet: 20 };
  // One pin left, the 10: it was standing after the first ball too, with two others unknown.
  eq(withSeen(seven, [10], TEN), { standing: [1, 2, 10], feet: 20, unknown: true });
  eq(withSeen(seven, [7, 10], TEN), { standing: [1, 7, 10], feet: 20, unknown: true });
  // Nothing fell: all three are known, and the ball isn't unknown any more.
  eq(withSeen(seven, [4, 7, 10], TEN), { standing: [4, 7, 10], feet: 20 });
  // The spare: nothing seen, nothing learned.
  eq(withSeen(seven, [], TEN), { standing: [1, 2, 3], feet: 20, unknown: true });
  // And the frame it makes is a valid one: the second ball's pins are among the first's.
  const g = normOne({ frames: [[withSeen(seven, [10], TEN), { standing: [10] }]] });
  eq(g.frames[0].map((s) => [s.standing.join('-'), !!s.unknown]), [['1-2-10', true], ['10', false]]);
});

test('which ball is saved when logged, and left out when not', () => {
  const db = normalizeDB({ sessions: [{ id: 's', date: '2026-11-01', games: [{ id: 'g', frames: [
    [{ standing: [10], spareBall: false }, { standing: [], spareBall: true }],
    [{ standing: [7], spareBall: null }, { standing: [7], spareBall: 'yes' }],
  ] }] }] });
  const [a, b] = db.sessions[0].games[0].frames;
  eq([a[0].spareBall, a[1].spareBall, 'spareBall' in b[0], 'spareBall' in b[1]], [false, true, false, false]);
  const small = compactJSON(db);
  eq(normalizeDB(JSON.parse(small)), db);
  eq(small.split('"spareBall"').length - 1, 2);
  // A ball as the game screen builds it, with nothing picked: null isn't written.
  eq(compactJSON({ standing: [], spareBall: null, feet: 20 }), '{"standing":[],"feet":20}');
});

test('spares by the ball they were thrown with, and a tip when one is clearly better', () => {
  // Six frames of 9 and a spare ball: made with the spare ball, missed with the strike ball.
  const frame = (spareBall, made) => [{ standing: [10] }, { standing: made ? [] : [10], spareBall }];
  const of = (frames) => computeStats([normalizeDB({ sessions: [{ id: 's', date: '2026-11-01', games: [{ id: 'g', frames }] }] }).sessions[0]]);
  const st = of([frame(true, true), frame(true, true), frame(true, true), frame(true, true), frame(true, false),
    frame(false, true), frame(false, false), frame(false, false), frame(false, false), [{ standing: [10] }, { standing: [10], spareBall: false }]]);
  eq(st.spareBalls, { spare: { n: 5, made: 4 }, strike: { n: 5, made: 1 } });
  const tip = tips(st, 'R').find((t) => t.title === 'Your spare ball is working');
  eq(!!tip && tip.topic === 'spares' && tip.text.includes('80%') && tip.text.includes('20%') && tip.basis.includes('10 spare balls'), true);
  // Not logged, or too few of one: nothing to compare.
  eq(of([frame(null, true), frame(null, false)]).spareBalls, { spare: { n: 0, made: 0 }, strike: { n: 0, made: 0 } });
  eq(tips(of([frame(true, true), frame(false, false)]), 'R').some((t) => t.title.includes('spare ball')), false);
});

test('balls by count count for strikes and spares, not for which pins you leave', () => {
  // 9/, 8 1, 7/, then strikes: a single pin made, two pins missed, three pins made.
  const rolls = [9, 1, 8, 1, 7, 3, ...Array(9).fill(10)];
  const of = (frames) => computeStats([normalizeDB({ sessions: [{ id: 's', date: '2026-11-01', games: [{ id: 'g', frames }] }] }).sessions[0]]);
  const st = of(countGame(rolls));
  eq([st.firstBalls, st.strikes, st.spareChances, st.sparesMade, st.singleChances, st.singleMade, st.opens, st.opensPerGame], [12, 9, 3, 2, 1, 1, 1, 1]);
  eq([st.leaves.length, st.leaveCount, st.splits, st.multiChances, st.splitChances, st.firstSeen, st.high], [0, 3, 0, 0, 0, 9, scoreGame(game(rolls)).total]);
  // The same game by pins knows its leaves.
  const pins = of(game(rolls));
  eq([pins.leaves.length, pins.multiChances + pins.splitChances, pins.firstSeen, pins.high], [3, 2, 12, st.high]);
  const m = gameMarks({ frames: countGame(rolls) });
  eq([m.strikes, m.opens, m.splitsMade], [9, 1, 0]);
});

test('the coach reads nothing into a leave it never saw', () => {
  eq(ballRead({ standing: [2], tags: [] }, 'R'), 'light');
  eq(ballRead({ standing: [2], unknown: true, tags: [] }, 'R'), null);
  eq(ballRead({ standing: [], tags: [] }, 'R'), 'strike');
});

test('fixing a ball by count keeps the next one while it still fits', () => {
  const second = { standing: [1], unknown: true };
  const was = [countShot(TEN, 7), second];
  eq(repairFrame(0, [countShot(TEN, 8), second], was).shots.length, 2); // 8 then 1 more: still fits
  eq(repairFrame(0, [countShot(TEN, 10), second], was).shots.length, 1); // a strike after all
  eq(repairFrame(0, [{ standing: [4, 7, 10] }, second], was).shots.length, 1); // the pins are known now: asked again
});

test('lanes: one lane or a pair, however it was typed', () => {
  eq(['13-14', '13 and 14', '14/13', '13 & 14', '13,14', ' 13 14 ', '13-13-14'].map(fmtLanes), Array(7).fill('13-14'));
  eq([fmtLanes('07'), fmtLanes('13, 20'), fmtLanes(''), fmtLanes('A')], ['7', '13, 20', '', 'A']);
  eq(parseLanes('14-13'), ['13', '14']);
  eq([laneLabel('12'), laneLabel('13 and 14'), laneLabel('')], ['Lane 12', 'Lanes 13-14', '']);
  eq([pairFor('13'), pairFor('14'), pairFor('1'), pairFor('13-14'), pairFor(''), pairFor('A')], ['13-14', '13-14', '1-2', null, null, null]);
  eq(laneKey('Strike Zone ', '14-13'), laneKey('strike zone', '13 and 14'));
});

test('lane notes: a pair finds the notes on either lane', () => {
  const notes = [];
  saveNote(notes, { center: 'Zone', lane: '13', verdict: 'avoid' });
  saveNote(notes, { center: 'Zone', lane: '14 and 13', tags: ['Ball return'] });
  saveNote(notes, { center: 'Zone', lane: '20', verdict: 'good' });
  saveNote(notes, { center: 'Zone', verdict: 'good', text: 'friendly desk' });
  eq(notes.map((n) => n.lane), ['13', '13-14', '20', '']);
  eq(laneNotesFor(notes, 'zone', '13-14').map((n) => n.lane), ['13', '13-14']);
  eq(laneNotesFor(notes, 'zone', '14').map((n) => n.lane), ['13-14']);
  eq(laneNotesFor(notes, 'zone', ''), []);
  eq(notesAt(notes, 'Zone').map((n) => n.lane), ['13', '20', '13-14']);
  eq(laneWarning(notes, 'Zone'), 'A good alley · Avoid lane 13 here · Good: 20');
  // Saving the pair again (typed the other way round) replaces its note.
  saveNote(notes, { center: 'Zone', lane: '13-14', text: 'fixed' });
  eq(notes.length, 4);
});

test('lane pairs: frames alternate from the lane the game started on', () => {
  const session = { lane: '13-14', games: [] };
  const lanes = (game) => Array.from({ length: 10 }, (_, f) => laneOfFrame(session, game, f));
  eq(lanes({ startLane: '13' }), ['13', '14', '13', '14', '13', '14', '13', '14', '13', '14']);
  eq(lanes({ startLane: '14' })[9], '13');
  eq(lanes({}), Array(10).fill(null)); // not said yet
  eq(laneOfFrame({ lane: '7' }, {}, 3), '7');
  eq(laneOfFrame({ lane: '' }, {}, 3), null);
  // The next game starts on the other lane; a game that didn't say doesn't count.
  eq(startLaneAfter(session), null);
  session.games.push({ startLane: '13' }, {});
  eq(startLaneAfter(session), '14');
  eq(startLaneAfter({ lane: '7', games: [{ startLane: '7' }] }), null);
});

test('your balls: kept tidy, care counted from the games bowled with them', () => {
  const clean = normalizeDB({
    balls: [
      { id: 'b1', name: ' Phaze II ', weight: 15, role: 'strike', cover: 'reactive', care: { surface: 10 } },
      { id: 'b2', name: 'Pearl spare', weight: 99, role: 'spare' },
      { name: '' },
      'x',
    ],
    sessions: [{
      id: 's1', date: '2026-11-01', center: 'Zone', lane: '13 and 14', ball: 'phaze ii', oilLength: 42,
      games: [
        { id: 'g1', startLane: '14', frames: game(Array(12).fill(10)).map((shots) => shots.map((x) => ({ ...x, ball: 'b2' }))) },
        { id: 'g2', startLane: '15', frames: game(Array(12).fill(10)).map((shots) => shots.map((x) => ({ ...x, ball: 'nope' }))) },
      ],
    }, { id: 's2', date: '2026-11-02', lane: '7', oilLength: 99, games: [{ id: 'g3', startLane: '7', frames: [] }] }],
  });
  const [phaze, pearl] = clean.balls;
  eq(clean.balls.length, 2);
  eq([phaze.name, phaze.weight, phaze.cover, phaze.retired, phaze.care], ['Phaze II', 15, 'reactive', false, { surface: 10, oil: null }]);
  eq([pearl.weight, pearl.cover], [null, 'plastic']); // a spare ball is plastic unless said
  const [s1, s2] = clean.sessions;
  eq([s1.lane, s1.oilLength, s2.oilLength], ['13-14', 42, null]);
  eq([s1.games[0].startLane, 'startLane' in s1.games[1], 'startLane' in s2.games[0]], ['14', false, false]);
  eq([s1.games[0].frames[0][0].ball, 'ball' in s1.games[1].frames[0][0]], ['b2', false]);
  eq(JSON.parse(compactJSON(clean)).sessions[0].games[1].frames[0][0].ball, undefined);
  // Phaze II is the session's ball (2 games); the pearl was logged on game 1's balls.
  eq([gamesWith(clean.sessions, phaze), gamesWith(clean.sessions, pearl)], [2, 1]);
  eq(careStatus(phaze, 75).map((c) => [c.key, c.since, c.due]), [['surface', 65, true], ['oil', 75, false]]);
  eq(careStatus(pearl, 500), []); // plastic needs nothing
  eq(careStatus({ cover: 'urethane', care: {} }, 90).map((c) => [c.key, c.due]), [['surface', true]]);
  eq(careReminders(clean.balls, clean.sessions), []);
  eq([ballUsed(clean.sessions, phaze), ballUsed(clean.sessions, { id: 'zz', name: 'New one' })], [true, false]);
  // Renaming a ball renames it in the sessions that name it.
  const data = { sessions: clean.sessions, settings: { last: { ball: 'Phaze II' } } };
  renameInSessions(data, 'Phaze II', 'Phaze 2');
  eq([s1.ball, data.settings.last.ball], ['Phaze 2', 'Phaze 2']);
});

test('two balls of the same name, told apart by their weights', () => {
  const a = { id: 'a', name: 'Phaze II', weight: 15, cover: 'reactive', care: {} };
  const b = { id: 'b', name: 'phaze ii', weight: 14, cover: 'reactive', care: {} };
  const c = { id: 'c', name: 'Pearl', weight: null, cover: 'plastic', care: {} };
  const balls = [a, b, c];
  eq([ballLabel(a, balls), ballLabel(b, balls), ballLabel(c, balls), ballLabel(a, [a, c])], ['Phaze II (15 lb)', 'phaze ii (14 lb)', 'Pearl', 'Phaze II']);
  // Found by the name with its weight; by the name alone only when it's the only one.
  eq([ballByName(balls, 'Phaze II (14 lb)')?.id, ballByName(balls, 'Phaze II'), ballByName([a, c], 'phaze ii')?.id, ballByName([a, c], 'Phaze II (15 lb)')?.id],
    ['b', null, 'a', 'a']);
  // Saving: a second one needs a different weight, and the first one needs a weight.
  eq(twinProblem([a, c], null, 'phaze ii', 14), null);
  eq(twinProblem([a, c], null, 'Phaze II', 15), 'You already have a Phaze II at 15 lb.');
  eq(twinProblem([a, c], null, 'Phaze II', null).startsWith('You already have a ball called Phaze II.'), true);
  eq(twinProblem([{ ...a, weight: null }, c], null, 'Phaze II', 14).startsWith('You already have a Phaze II with no weight'), true);
  eq(twinProblem(balls, a, 'Phaze II', 15), null); // editing a ball keeps its own name
  // Adding the twin: sessions with the first one follow its new label, and keep counting for it.
  const db = { balls: [a, c], sessions: [{ ball: 'Phaze II', spareBallName: 'Pearl', games: [{ done: true, frames: [] }] }], settings: { last: { ball: 'Phaze II' } } };
  let before = labelsOf(db.balls);
  db.balls.push(b);
  relabelSessions(db, before);
  eq([db.sessions[0].ball, db.settings.last.ball, db.sessions[0].spareBallName], ['Phaze II (15 lb)', 'Phaze II (15 lb)', 'Pearl']);
  eq([gamesWith(db.sessions, a, db.balls), gamesWith(db.sessions, b, db.balls), ballUsed(db.sessions, b, db.balls)], [1, 0, false]);
  // Deleting the twin: the plain name comes back.
  before = labelsOf(db.balls);
  db.balls.pop();
  relabelSessions(db, before);
  eq(db.sessions[0].ball, 'Phaze II');
});

test('by ball and by lane: first balls split by the ball and the lane', () => {
  const balls = [{ id: 'b1', name: 'Phaze' }, { id: 'b2', name: 'Hammer' }];
  const strikes = game(Array(12).fill(10));
  const withBall = (frames, id) => frames.map((shots) => shots.map((x) => ({ ...x, ball: id })));
  const sessions = [
    { id: 'a', center: 'Zone', lane: '13-14', ball: 'Phaze', games: [{ id: 'g1', done: true, score: 300, startLane: '13', frames: strikes }] },
    { id: 'b', center: 'Zone', lane: '7', ball: 'Phaze', games: [{ id: 'g2', done: true, score: 90, frames: withBall(game(Array(20).fill(4).map((k, i) => (i % 2 ? 5 : 4))), 'b2') }] },
  ];
  eq(ballSplit(sessions, balls).map((r) => [r.name, r.n, r.strikes]), [['Phaze', 12, 12], ['Hammer', 10, 0]]);
  // The pair: frames 1, 3, 5, 7, 9 on 13; 2, 4, 6, 8 and the 10th (3 strikes) on 14.
  eq(laneSplit(sessions).map((r) => [r.lane, r.n, r.strikes, r.chances, r.made]), [['7', 10, 0, 10, 0], ['14', 7, 7, 0, 0], ['13', 5, 5, 0, 0]]);
});

test('house balls: named by the session, with their weight', () => {
  eq([houseLabel(12), houseLabel(null)], ['House ball 12 lb', 'House ball']);
  eq([houseWeight('House ball 12 lb'), houseWeight('house ball 9lb'), houseWeight('House ball'), houseWeight('Old house ball'), houseWeight('House 12 lb'), houseWeight('')],
    [{ weight: 12 }, { weight: 9 }, { weight: null }, null, null, null]);
  const sessions = [{ ball: 'House ball 14 lb' }, { ball: 'Phaze', spareBallName: 'House ball 10 lb' }, { ball: 'House ball' }];
  eq([lastHouseWeight(sessions), lastHouseWeight(sessions.slice(0, 1)), lastHouseWeight([{ ball: 'Phaze' }])], [10, 14, null]);
  // One of your balls called "House ball" is yours, not the center's.
  const mine = [{ id: 'h', name: 'House ball', weight: null }];
  eq([sessionHouseBall(sessions[1], true, []), sessionHouseBall(sessions[1], false, []), sessionHouseBall(sessions[2], false, mine)], ['House ball 10 lb', null, null]);
  // First balls: one thrown with the house spare ball counts for it, not the session's ball.
  const frames = game(Array(12).fill(10)).map((shots, f) => shots.map((x) => ({ ...x, spareBall: f === 0 })));
  const split = ballSplit([{ id: 's', center: 'Zone', lane: '', ball: 'Phaze', spareBallName: 'House ball 10 lb', games: [{ id: 'g', done: true, score: 300, frames }] }], []);
  eq(split.map((r) => [r.name, r.n]), [['Phaze', 11], ['House ball 10 lb', 1]]);
});

test('the Rule of 31', () => {
  eq([ruleOf31(42), ruleOf31(35), ruleOf31(31), ruleOf31(52), ruleOf31(null)], [11, 4, 1, 21, null]);
});

const failed = results.filter((r) => !r.ok);
const out = document.getElementById('out');
out.textContent =
  results.map((r) => `${r.ok ? 'PASS' : 'FAIL'} ${r.name}${r.ok ? '' : ' :: ' + r.msg}`).join('\n') +
  `\n\n${results.length - failed.length}/${results.length} passed`;
document.title = failed.length ? 'FAILED' : 'PASSED';
// Picked up by tests/run_tests.py; harmless when opened by hand.
fetch('/__results', { method: 'POST', body: out.textContent }).catch(() => {});
