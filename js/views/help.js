// Help: how to use the app plus a beginner glossary.

import { db } from '../storage.js';
import { GLOSSARY } from '../terms.js';
import { mountLaneMap } from '../lanemap.js';
import { topbar } from '../ui.js';
import { esc } from '../util.js';

const ORDER = ['boards', 'feet', 'arrows', 'breakpoint', 'hit', 'carry', 'strike', 'spare', 'split', 'spareAim', 'speed', 'oil', 'ruleOf31', 'log', 'laneNotes', 'lanePair', 'cover', 'ballCare'];

// Logging questions, folded: tap one to open it.
const FAQ = [
  ['Wrong pins?', 'Tap the ball on the scoreboard, during or after the game, and fix them. If a strike was really a 9, the app asks for the frame\'s 2nd ball, and the score updates when you save.'],
  ['Didn\'t see which pins were left?', 'Tap <strong>Not sure which pins? Enter the count</strong> under the pins and pick how many fell. The ball counts for your score, strikes and spares; it\'s left out of what needs the pins themselves (your leaves, splits, the spare aim). On the next ball you can tap the pins still standing, or tap the first ball on the scoreboard later to set its pins.'],
  ['Forgot to log a game?', 'Tap <strong>Add a score</strong> on Home or on the session screen and type its final score. A game left in progress there is finished with that score. The game counts toward your average, high game and series; strikes and spares count only for the balls you logged.'],
  ['Wrong date?', 'To move one game, tap <strong>Move to another date</strong> on its summary. To move a whole session, tap Edit on the session screen and change the date.'],
  ['How do I share a game?', 'Tap the share button at the top of its summary to send a picture of the scorecard.'],
];

export function render(root) {
  root.innerHTML = `
    ${topbar({ title: 'Help &amp; glossary' })}
    <div class="page help">
      <section class="card">
        <h3>Logging a ball</h3>
        <ol>
          <li><strong>Pins:</strong> tap the pins still standing. Strike? Don't tap anything and press Save.</li>
          <li><strong>Your line:</strong> your last feet and arrow are filled in for you. Moved? Tap the arrows next to Feet or Arrow to move a board, or <strong>Change</strong> to tap the lane. The first time, tap the lane where your feet started and the arrow the ball rolled over.</li>
          <li>Press <strong>Save</strong>. Made a mistake? <strong>Undo</strong> brings the last ball back so you can fix it.</li>
        </ol>
        <p class="hint"><strong>What to log</strong>, under the frame number on the game screen (tap Change), sets how much you enter. <strong>Frame scores</strong> is quickest: each ball's pin count (X, 9, /), one tap a ball. <strong>Pins only</strong> adds which pins were left. <strong>Everything</strong> adds the breakpoint and, under More details, the pin hit, which ball you threw, ball speed and how it felt, each with a line of coaching. After the game, tap any ball on the summary, or <strong>Add details</strong>, to fill in your feet, arrow and the rest. Each ball starts from the line of the ball before it, and the pins stay as you entered them.</p>
        <ul class="leaves faq" id="helpFaq">
          ${FAQ.map(([q, a]) => `<li><details><summary><span class="leave-info">${q}</span></summary><p class="hint">${a}</p></details></li>`).join('')}
        </ul>
      </section>

      <section class="card">
        <h3>Getting better</h3>
        <ol>
          <li><strong>Coach</strong> (tab bar, or the speech bubble next to your score during a game): before you bowl it tells you where to start, during a game it reads your last balls and says when to move your feet or arrow, and after a session it sums up your day. Tap a question to ask more.</li>
          <li><strong>Spare aim:</strong> on a spare ball the app suggests where to stand and which arrow to hit (the 3-6-9 system). A spare you haven't logged before starts on it; otherwise tap <strong>Use</strong> under your line. Missed one? Tap <strong>Left</strong> or <strong>Right</strong> under the pins: after a few tries the aim moves a board or two toward what works for you.</li>
          <li><strong>Spare practice</strong> (Home): pick a leave, throw at it, and tap Made, or Left or Right for the way it missed. You'll see your make rate for each leave grow over time.</li>
          <li><strong>Lane notes</strong> (Home, or the session and game summary screens): mark a lane, a pair or a whole alley Avoid or Good and note what was wrong. Home and the session form remind you next time, so you can ask for another lane.</li>
          <li><strong>My balls</strong> (Settings): save the balls you own to pick them with one tap. Stats → First ball compares them, and the app tells you when one is due a surface refresh or an oil extraction.</li>
          <li><strong>Goals</strong> (Home): set a target, like 60% spares, and watch your last 10 games close in on it.</li>
          <li><strong>Stats</strong> shows what's working: best lines, how accurate you are, how your speed and feel affect strikes, and how your scores change from game to game and frame to frame.</li>
          <li><strong>League nights</strong> (Settings → League): switch on "I bowl in a league", then mark league nights when you start a session. The app keeps your book average and adds your handicap to each league game and series.</li>
          <li><strong>Monthly and Lifetime</strong> (Stats): how each month went and how it compares with the month before; your totals since your first game, how your scores spread out, and milestones like your first 200 game or 100 games bowled.</li>
        </ol>
      </section>

      <section class="card">
        <h3>Reading the lane</h3>
        <p class="hint">A lane is 60 feet from the foul line to the head pin. This one is drawn to scale along its length; the width is stretched so you can see the 39 boards. The numbers on the edge are feet from the foul line.</p>
        <p class="hint">Try it: tap the approach to move your feet, the front of the lane to pick an arrow, and further down to set where the ball hooks. Nothing here is saved.</p>
        <div id="demoLane"></div>
      </section>

      <section class="card tip">
        <strong>${GLOSSARY.followMiss.title}</strong>
        <p>${esc(GLOSSARY.followMiss.text).replace(/\n\n/g, '</p><p>')}</p>
      </section>

      <section class="card">
        <h3>Glossary</h3>
        <dl class="glossary">
          ${ORDER.map((k) => `<dt>${esc(GLOSSARY[k].title)}</dt><dd>${esc(GLOSSARY[k].text).replace(/\n\n/g, '<br><br>')}</dd>`).join('')}
        </dl>
      </section>

      <section class="card">
        <h3>Install on your phone</h3>
        <p>Open this page in Chrome or Samsung Internet, open the menu (⋮ or ☰), and choose <strong>Add to Home screen</strong> or <strong>Install app</strong>. It then opens like a normal app and works without internet.</p>
      </section>
    </div>`;

  mountLaneMap(root.querySelector('#demoLane'), {
    hand: db.settings.hand,
    value: { feet: 20, target: 10, breakpoint: 7 },
  });
}
