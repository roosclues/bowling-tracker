// Labels and beginner-friendly explanations shared across screens.

import { MIRROR } from './spares.js';

// Where a first ball hit the pins. `desc` says what it is in plain words; `more` is the coach's
// next step for someone past the basics (shown under it as "Going further").
export const HITS = [
  { key: 'pocket', label: 'Pocket', desc: 'Perfect strike spot: between the 1 and 3 pins (1 and 2 if you bowl left-handed).',
    more: 'A pocket hit that leaves a corner pin is about angle and energy, not aim. Stats → First ball shows what your pocket hits leave, and what to change.' },
  { key: 'high', label: 'High', desc: 'Hit too much of the head pin (the 1 pin), too far to the far side. Often leaves splits.',
    more: 'The ball hooked too early or too much. Keep your arrow and move your feet 2 boards away from your bowling-hand side, or add a little speed.' },
  { key: 'light', label: 'Light', desc: 'Barely touched the head pin, so the ball was too far toward your hand side. Often leaves the 10 pin (7 for lefties) or the 5 pin.',
    more: 'The ball didn\'t finish. Keep your arrow and move your feet 2 boards toward your bowling-hand side, or take a little speed off.' },
  { key: 'brooklyn', label: 'Brooklyn', desc: 'Crossed over and hit the opposite pocket (1-2 for righties, 1-3 for lefties).',
    more: 'Usually a ball pulled across your body, sometimes far too much hook. Check that it rolled over your arrow before you move anything.' },
  { key: 'missed', label: 'Missed 1 pin', desc: 'Missed the head pin completely but stayed on the lane.',
    more: 'This is a miss at the arrows, not a lane problem. Same feet, same arrow, and watch the ball roll over it.' },
  { key: 'gutter', label: 'Gutter', desc: 'Ball fell into the gutter.',
    more: 'Mostly a ball dropped or pulled at the release. One slow, smooth swing fixes more than any move on the lane.' },
];
// Under Pin hit before one is picked.
export const HIT_HINT = {
  desc: 'Where the ball hit the pins.',
  more: 'The hit tells you which way to move; the pins left standing tell you how the ball carried.',
};

// "How it felt" tags. Stats read some of them by name. In the order shown: where the ball
// went, the delivery, then your head.
export const TAG = {
  hitArrow: 'Hit my arrow',
  missedLeft: 'Missed left',
  missedRight: 'Missed right',
  goodRelease: 'Good release',
  smooth: 'Felt smooth',
  rushed: 'Rushed',
  late: 'Late release',
  dropped: 'Dropped it early',
  pulled: 'Pulled it',
  offBalance: 'Off balance',
  pressure: 'Under pressure',
};
export const TAGS = Object.values(TAG);

// What the game screen asks for (Settings, the session form and the game screen): with Frame
// scores each ball's pin count, and from Pins only up which pins were left, and more.
// Feet & arrow is the default.
export const LOG_LEVELS = [
  { key: 'frames', label: 'Frame scores' },
  { key: 'pins', label: 'Pins only' },
  { key: 'line', label: 'Feet & arrow' },
  { key: 'all', label: 'Everything' },
];
export const logLabel = (key) => LOG_LEVELS.find((l) => l.key === key)?.label ?? '';

// One-tap problems for a lane note.
export const LANE_TAGS = ['Ball return', 'Pinsetter', 'Scoring screen', 'Oily', 'Dry', 'Sticky approach', 'Slippery approach'];

export const GLOSSARY = {
  boards: {
    title: 'Boards',
    text: 'A lane is made of 39 wooden strips called boards. They are counted from your bowling-hand side: for a right-hander, board 1 is the far right edge and board 20 is the middle. Lefties count from the left.',
  },
  feet: {
    title: 'Feet position',
    text: 'The board your sliding foot starts on (left foot for right-handers, right foot for lefties). Use the dots on the approach: they are on boards 5, 10, 15, 20, 25, 30 and 35, lined up with the arrows, and the big center dot is board 20. Feet between two dots? Count the boards from the nearest dot.',
  },
  arrows: {
    title: 'Arrows (target)',
    text: 'The 7 triangle arrows painted about 15 feet past the foul line. They sit on boards 5, 10, 15, 20, 25, 30 and 35. Aiming at an arrow is much easier than aiming at the pins. Record the arrow your ball actually rolled over.',
  },
  breakpoint: {
    title: 'Breakpoint',
    text: 'The spot near the end of the lane where the ball stops going straight and starts to hook toward the pins. If your ball goes straight, leave it blank.',
  },
  hit: {
    title: 'Pin hit',
    text: `Where your first ball met the pins. It's the quickest read of your line: the hit says which way to move, before the pins left say anything.\n\n${HITS.map((h) => `${h.label}: ${h.desc} ${h.more}`).join('\n\n')}`,
  },
  whichBall: {
    title: 'Which ball',
    text: 'The ball you threw this shot with: your strike ball (the one that hooks) or a spare ball.\n\nNew to this? Use one ball for everything and skip it.\n\nGoing further: a plastic spare ball barely hooks, so it goes where you point it whatever the oil is doing. Many experienced bowlers throw one at corner pins (the 7 and the 10) and at any single pin. Log it and Stats → Spares compares your spare rate with each ball.',
  },
  feel: {
    title: 'How it felt',
    text: 'What you noticed about the ball you just threw. Tap it right away, while you still feel it; one or two is plenty. Stats → Feel then shows your strike rate with each, which tells you the one habit worth fixing.\n\nHit my arrow, Missed left, Missed right: did the ball roll over the arrow you aimed at? Most bad shots are a missed arrow, not a wrong line.\n\nGood release, Felt smooth: the ball came off your hand cleanly and nothing was forced. Note these too: they show what your good shots have in common.\n\nRushed: your feet got to the line before your swing did. Slow your first step.\n\nLate release: you held on too long and the ball went up or was pulled across. Let it roll off your hand at the bottom of the swing.\n\nDropped it early: the ball left your hand before the line and landed short, with little hook. Usually a grip that is too loose, or bending at the waist instead of the knee.\n\nPulled it: your arm swung across your body, so the ball went to the far side of your arrow. Keep your swing close to your hip and follow through toward the target.\n\nOff balance: you fell away or took a step at the line. Hold your finish until the ball hits the pins.\n\nUnder pressure: a shot that mattered (the 10th frame, a string of strikes, a close match). It shows whether your nerves cost you pins.',
  },
  split: {
    title: 'Split',
    text: 'The head pin is down and the pins left standing have a gap between them, like the 7-10 or 4-6. Splits are hard to pick up and usually come from high hits.',
  },
  spare: {
    title: 'Spare',
    text: 'Knocking down all remaining pins with your second ball. Scored as 10 plus the pins from your next ball.',
  },
  strike: {
    title: 'Strike',
    text: 'All 10 pins on the first ball. Scored as 10 plus the pins from your next two balls.',
  },
  turkey: {
    title: 'Turkey',
    text: 'Three strikes in a row. Two in a row is a double; four is a 4-bagger. Here each run of 3 or more strikes counts as one turkey, so 5 in a row is still one.',
  },
  double: {
    title: 'Double',
    text: 'Two strikes in a row. Strikes in a row are worth the most: each strike adds the next two balls as a bonus, so a run of strikes is what turns a 170 game into a 220.',
  },
  mark: {
    title: 'Mark',
    text: 'A frame with a strike or a spare. In the 10th frame a mark also earns extra balls, so it often decides the last 10 to 30 pins of a game.',
  },
  multiPin: {
    title: 'Multi-pin spare',
    text: 'A spare with 2 or more pins left that is not a split, like the 3-6 or 2-4-5. Usually easier than they look: aim for the pin nearest to you and let it carry the others.',
  },
  handicap: {
    title: 'Handicap',
    text: 'Extra pins a league adds to each game so bowlers of different levels can compete. Most leagues use a percentage of the difference between a base score and your average, like 90% of 220: with a 170 average that is 45 pins a game. Your league sheet tells you the numbers your league uses.',
  },
  bookAverage: {
    title: 'Book average',
    text: 'The league average on your league sheet. Leagues round it down: 168.9 counts as 168. Your handicap is worked out from the average you had before the night, so the games you bowl tonight count from next week.',
  },
  clean: {
    title: 'Clean game',
    text: 'A game with a strike or a spare in every frame: no open frames at all. Clean games are how steady bowlers score well even without many strikes.',
  },
  carry: {
    title: 'Carry',
    text: 'A pocket hit should be a strike, but sometimes pins stay up anyway. Which pins stay tells you why: a 10 pin (7 for lefties) means the ball was too weak, a 4 pin (6 for lefties) means it hooked too hard, and a single back pin on the far side (the 7, 8 or 9 for righties) is often just bad luck. Needs "Pin hit" recorded (What to log: Everything).',
  },
  speed: {
    title: 'Ball speed',
    text: 'Many lane screens show speed after each shot, in km/h or mph (switch in Settings). Most bowlers are between 22 and 29 km/h (14 to 18 mph). Keeping it steady matters more than going fast.\n\nGoing further: speed and hook work against each other. A slower ball hooks earlier and more; a faster one skids further and hooks less. So when the ball starts hitting high as the lane dries, a little more speed does the same job as moving your feet. Within 1 km/h (about 0.5 mph) from ball to ball is a repeatable release; a speed that drops through a session usually means you are getting tired.',
  },
  oil: {
    title: 'Oil pattern',
    text: 'Lanes are oiled so balls skid before they hook. "House shot" is the normal pattern most bowling centers use. Leave it as Unknown if you are not sure.\n\nGoing further: if you know the pattern\'s length in feet (on the pattern sheet, or ask the desk), type it in and the Rule of 31 suggests where your ball should turn.',
  },
  spareAim: {
    title: 'Spare aiming (3-6-9 system)',
    text: 'Start from your strike line, keep the same arrow, and only move your feet. Find the key pin (the pin closest to you), then:\n\nPins on the far side from your bowling hand: move your feet toward your hand side, 3 boards for the 2 or 8 pin, 6 for the 4 pin and 9 for the corner pin (7 for right-handers, 10 for lefties).\n\nPins on your hand side: move your feet away from it, 4 boards for the 3 or 9 pin, 8 for the 6 pin and 12 for the corner pin, and throw it straight.\n\nThe app works these boards out for you. It\'s a starting point: if you keep missing the same way, adjust by a board or two.\n\nThe app does that for you too. Once you\'ve logged a few tries at a pin with your feet and which way you missed, the aim moves up to 2 boards toward what works for you, following "move your feet the way you missed". Your makes count too: they keep the aim where you made them.',
  },
  laneNotes: {
    title: 'Lane notes',
    text: 'Your own notes about a bowling alley and its lanes: mark a lane (or a pair, like 13-14) or the whole alley Avoid or Good, tap what was wrong (ball return, pinsetter, scoring screen, oil, approach), and add a few words. Next time, Home, the session form and the coach remind you, so you can ask the desk for a different lane, or go somewhere else.',
  },
  lanePair: {
    title: 'Lane pairs',
    text: 'Two lanes side by side share a ball return, odd lane on the left: 1-2, 3-4, 13-14. In league play you bowl on both, moving to the other lane every frame, so frames 1, 3, 5, 7 and 9 are on the lane you started on and frames 2, 4, 6, 8 and 10 on the other. Next game you usually start on the other lane.\n\nTell the app which lane each game started on and it shows which lane you\'re on now, and Stats shows how you do on each one. The two lanes are rarely the same: one is often drier, or faster.',
  },
  cover: {
    title: 'Cover',
    text: 'What the outside of the ball is made of. It decides most of how much the ball hooks.\n\nReactive (resin): grips the lane and hooks the most. Nearly every strike ball is reactive.\n\nUrethane: hooks less, earlier and more smoothly. Good on dry or short oil patterns.\n\nPlastic (polyester): hardly hooks at all, so it goes where you point it. The usual spare ball, and the usual house ball.',
  },
  ballCare: {
    title: 'Ball care',
    text: 'A reactive ball soaks up lane oil and its surface wears smooth, so it slowly loses hook.\n\nAfter every session: wipe it with a microfiber towel and a ball cleaner.\n\nAbout every 60 games: refresh the surface (a pro shop does it in minutes, or use a pad at home).\n\nAbout every 90 games: have the oil taken out (a pro shop\'s ball oven, or a hot-water soak).\n\nUrethane needs a surface refresh about every 90 games; plastic needs only a wipe. The app counts the games you log with each ball and reminds you: tap "Surface refreshed today" or "Oil taken out today" on the ball when it\'s done.',
  },
  ruleOf31: {
    title: 'Rule of 31',
    text: 'A starting point for a new oil pattern: take the pattern\'s length in feet and subtract 31. That\'s the board where your ball should turn toward the pins (the breakpoint). A 42-foot pattern: 42 - 31 = board 11. A short 35-foot one: board 4, near the edge.\n\nPick feet and an arrow that send the ball out to that board, bowl a few, then move from what the ball does. Longer patterns push the breakpoint toward the middle; on a house shot it\'s only a rough guide. The length is on the pattern sheet, or ask the desk.',
  },
  log: {
    title: 'What to log',
    text: 'Frame scores: each ball by how many pins it knocked down (X, 9, /), one tap a ball. Your score, strikes, spares and open frames all count; which pins you leave, and splits, aren\'t known for those balls. On the other choices, "Not sure which pins?" under the pins does the same for one ball.\n\nPins only: just the pins left standing. Quickest, for busy league nights. Your score and spare stats still count; line stats only use balls with a line recorded.\n\nFeet & arrow: the pins, plus the board your feet started on and the arrow the ball rolled over. They carry over from your last ball, so you only change them when you move.\n\nEverything: also the breakpoint, pin hit, which ball, ball speed and how it felt, for the stats that use them.\n\nAnything you skip can be filled in from the game summary afterwards.',
  },
  followMiss: {
    title: 'Move your feet the way you missed',
    text: 'Keep the same arrow, and if the ball misses the pocket, move your feet 2 boards in the direction of the miss.\n\nLight hits (ball ended up too far toward your bowling-hand side): move your feet 2 boards toward your hand side, a lower board number (e.g. 20 → 18).\n\nHigh or Brooklyn hits: move your feet 2 boards away from your hand side, a higher board number (e.g. 20 → 22).\n\nChange one thing at a time.',
  },
};

// The Rule of 31: the board a ball should turn at on an oil pattern `ft` feet long, or null.
export function ruleOf31(ft) {
  return ft == null ? null : Math.min(30, Math.max(1, ft - 31));
}

export function ordinal(n) {
  return n + (['th', 'st', 'nd', 'rd'][(n % 100 > 10 && n % 100 < 14) ? 0 : n % 10] || 'th');
}

export function arrowLabel(board) {
  if (board == null) return '–';
  if (board === 20) return `Board 20 · center arrow`;
  if (board % 5 === 0 && board >= 5 && board <= 35) return `Board ${board} · ${ordinal(board / 5)} arrow`;
  return `Board ${board}`;
}

export function feetLabel(board) {
  if (board == null) return '–';
  return board === 20 ? 'Board 20 · center dot' : `Board ${board}`;
}

export function hitLabel(key) {
  return HITS.find((h) => h.key === key)?.label ?? '';
}

// What a leave after a pocket hit usually means, written for a right-hander. Left-handers
// leave the mirror-image pins (the 7 instead of the 10), and {away}/{toward} become the
// side away from / toward the bowling hand. `fix` is false when there's nothing to change.
const WEAK = { label: 'Weak hit', fix: true, text: 'The ball reached the pins with too little angle or energy. Move your feet 2 boards {away} and keep your arrow, or try a stronger ball.' };
const STRONG = { label: 'Too strong', fix: true, text: 'The ball hooked too hard into the pocket. Move your feet 1–2 boards {toward}, or add a little speed.' };
const LUCK = { label: 'Small miss', fix: false, text: 'A small miss in the pocket, often just bad luck. Keep your line.' };
const CARRY = {
  10: WEAK, '6-10': WEAK,
  4: STRONG, '4-7': STRONG, '4-9': STRONG, '4-7-9': STRONG,
  5: { label: 'Lost energy', fix: true, text: 'The ball lost its energy before the pins. Add a touch of speed, or roll the ball more instead of spinning it.' },
  7: LUCK, 8: LUCK, 9: LUCK,
};

// { label, text, fix } for the pins a pocket hit left, or null for an unusual leave.
export function carryNote(pins, hand) {
  const key = (hand === 'L' ? pins.map((p) => MIRROR[p]).sort((a, b) => a - b) : pins).join('-');
  const note = CARRY[key];
  if (!note) return null;
  const away = hand === 'L' ? 'right' : 'left';
  const toward = hand === 'L' ? 'left' : 'right';
  return { ...note, text: note.text.replace('{away}', away).replace('{toward}', toward) };
}

export function infoButton(term) {
  return `<button type="button" class="info" data-term="${term}" aria-label="Explain: ${GLOSSARY[term]?.title ?? 'this'}">i</button>`;
}
