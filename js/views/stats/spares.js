// Stats → Spares: spare rates, what missed spares cost, tips, and each common leave with its
// aim and your practice results.

import { db } from '../../storage.js';
import { spareAimFor, practiceByLeave, sparePinsLost } from '../../stats.js';
import { miniPins } from '../../pins.js';
import { infoButton } from '../../terms.js';
import { tipsHTML, kvRow } from '../../ui.js';
import { fmtPct, fmtShortDate, pct, plural } from '../../util.js';
import { tile, tileCount, NO_BALLS } from './parts.js';

function leavesCard(st, hand) {
  if (!st.leaves.length) {
    // Leaves entered by their count say how many pins, not which: nothing to list.
    return `
      <section class="card" id="leaves">
        <div class="card-h"><h3>Most common leaves</h3></div>
        <p class="hint">${st.leaveCount
          ? 'Your balls were entered by their count, so which pins you leave isn\'t known. Tap the pins on a ball to see your leaves here.'
          : 'No leaves yet. All strikes? 🎳'}</p>
      </section>`;
  }
  // Aims start from your usual strike line over all games and learn from your tries, like
  // the game screen and practice.
  const practice = practiceByLeave(db.practice);
  const outcome = (x) => {
    if (!x.next) return 'no 2nd ball yet';
    const still = x.next.standing;
    const result = !still.length ? 'picked up' : x.next.unknown ? `missed, left ${plural(still.length, 'pin')}` : `missed, left ${still.join('-')}`;
    const used = [x.next.feet != null && `feet ${x.next.feet}`, x.next.target != null && `arrow ${x.next.target}`].filter(Boolean);
    return result + (used.length ? ` · ${used.join(', ')}` : '');
  };
  return `
    <section class="card" id="leaves">
      <div class="card-h"><h3>Most common leaves</h3><small>tap one for details</small></div>
      <ul class="leaves">${st.leaves.slice(0, 8).map((l) => {
        const name = l.standing.join('-');
        const aim = spareAimFor(l.standing, db.sessions, db.practice, hand);
        const p = practice.get(name);
        return `
        <li><details>
          <summary>
            ${miniPins(l.standing, 40)}
            <span class="leave-info">
              <span class="leave-name"><strong>${name}</strong>${l.split ? ' <span class="tag-split">split</span>' : ''}</span>
              <span class="sub">Left ${l.count}× (${pct(l.count, st.firstBalls)}% of 1st balls) · picked up ${l.made}/${l.chances}${p ? ` · practice ${p.made}/${p.n}` : ''}</span>
              <span class="sub">Aim: feet ${aim.feet}${aim.learned ? ` (3-6-9: ${aim.base})` : ''} · arrow ${aim.target}${l.worked ? ` · worked for you: feet ${l.worked.feet}, arrow ${l.worked.target} (${l.worked.made}/${l.worked.n})` : ''}</span>
            </span>
          </summary>
          <div class="leave-more">
            <ul class="leave-hist">${l.history.slice(-8).reverse().map((x) => `
              <li>${fmtShortDate(x.session.date)} · game ${x.gameNo}, frame ${x.frame + 1}: ${outcome(x)}</li>`).join('')}</ul>
            <a class="link" href="#/practice/${name}">Practice the ${name} →</a>
          </div>
        </details></li>`;
      }).join('')}</ul>
      <p class="hint">Aims use the 3-6-9 system from your usual strike line, moved a board or two by your own tries. ${infoButton('spareAim')}</p>
    </section>`;
}

function spareCostCard(lost) {
  if (!lost) return '';
  const all = Math.round(lost.all);
  return `
    <section class="card" id="spareCost">
      <div class="card-h"><h3>What missed spares cost</h3><small>pins a game</small></div>
      ${all === 0 ? '<p class="hint">You made every spare you had a chance at. Nothing lost!</p>' : `
      <ul class="kv">
        ${kvRow('Missed spares', all, { sub: 'if you\'d made every one' })}
        ${kvRow('Missed single pins', Math.round(lost.singles), { sub: 'the easiest ones to fix' })}
      </ul>
      <p class="hint">A missed spare costs the pins left standing and the bonus your next ball would have added.</p>`}
    </section>`;
}

// Spares with your spare ball against your strike ball, once both have a few tries ("Which
// ball" under More details).
const BALLS_MIN = 5;
function ballsCard({ spare, strike }) {
  if (spare.n < BALLS_MIN || strike.n < BALLS_MIN) return '';
  return `
    <section class="card" id="spareBalls">
      <div class="card-h"><h3>Spare ball vs strike ball</h3>${infoButton('whichBall')}</div>
      <ul class="kv side">
        ${kvRow('With your spare ball', fmtPct(spare.made, spare.n), { side: `${spare.made} of ${spare.n}` })}
        ${kvRow('With your strike ball', fmtPct(strike.made, strike.n), { side: `${strike.made} of ${strike.n}` })}
      </ul>
    </section>`;
}

export function body({ st, hints }) {
  const practiced = db.practice.length;
  const practiceMade = db.practice.filter((p) => p.made).length;
  const practiceLine = practiced ? `<p class="meta" id="practiceLine">Spare practice: ${practiceMade} of ${practiced} made (${fmtPct(practiceMade, practiced)})</p>` : '';
  const practiceLink = '<a class="btn block" href="#/practice">Go to Spare practice</a>';
  // Only typed scores in these games: no spares to count, but practice still applies.
  if (!st.firstBalls) return `${NO_BALLS}${practiceLine}${practiceLink}`;
  return `
      <div class="tiles pairs" id="spareTiles">
        ${tile(fmtPct(st.sparesMade, st.spareChances), 'Spares made', tileCount(st.sparesMade, st.spareChances))}
        ${tile(fmtPct(st.singleMade, st.singleChances), '1-pin spares', tileCount(st.singleMade, st.singleChances))}
        ${tile(fmtPct(st.multiMade, st.multiChances), `Multi-pin spares ${infoButton('multiPin')}`, tileCount(st.multiMade, st.multiChances))}
        ${tile(fmtPct(st.splitMade, st.splitChances), `Splits made ${infoButton('split')}`, tileCount(st.splitMade, st.splitChances))}
      </div>
      ${spareCostCard(sparePinsLost(st))}
      ${ballsCard(st.spareBalls)}
      ${tipsHTML(hints.filter((t) => t.topic === 'spares'))}
      ${leavesCard(st, db.settings.hand)}
      ${practiceLine}
      ${practiceLink}`;
}
