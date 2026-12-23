// Update history shown on the "What's new" screen, newest first.
// Add an entry with version: 'next' at the top for each update; tools/bump_version.py
// stamps it with the real version number when publishing.

// The notes for the installed version: the newest entry published up to it. A fix published
// without notes (bump_version.py --no-changelog) has none of its own, so it shows the one before.
// Versions are 'vYYYYMMDD-HHMM', so they compare as text.
export function notesFor(version) {
  return CHANGELOG.find((r) => r.version !== 'next' && r.version <= version) ?? null;
}

export const CHANGELOG = [
  {
    version: 'v20261223-1636',
    title: 'House balls, What to log at the top, and typed boards',
    items: [
      "Bowling with a house ball? When you start a session, House ball sits next to your own balls, for your ball and your spare ball: tap it and type its weight. With What to log: Everything, Which ball lists tonight's house ball too.",
      "What to log is now a line under the frame number on the game screen. Tap Change to switch, say from Everything back to Pins only, in the middle of a game.",
      "Feet, arrow and breakpoint each have a box: tap the number and type the board. The ‹ › buttons still move it one board.",
    ],
  },
  {
    version: 'v20261222-1816',
    title: 'Automatic backups, a smarter coach, and twin balls',
    items: [
      "Automatic backups: each day you open the app, it keeps a copy of your data on this phone, the last 3. Settings → Automatic backups lists them; tap Restore to go back to one (and Undo last restore if you change your mind). They undo a mistake, but they're lost with the browser's data, so still save a backup to Drive now and then.",
      "A first ball that misses every pin is no longer called a spare you keep missing (\"the 1-2-3-4-5-6-7-8-9-10\"). The coach now says how to stop gutter balls, during a game too: it's the release, not your line.",
      "The coach's \"Work on\" and \"How do I make more spares?\" now name the same spare, from your recent games.",
      "My balls: two balls with the same name are fine when their weights differ. They show as Phaze II (15 lb) and Phaze II (14 lb) wherever you pick a ball, and your games with the first one stay with it.",
      "Ball care: tapped Surface refreshed or Oil taken out by mistake? Tap Undo in the message. Or open Change the counts on the ball and type the right number of games.",
    ],
  },
  {
    version: 'v20261222-0848',
    title: 'Bowling Tracker is now Tenpin Notebook',
    items: [
      "The app has a new name: Tenpin Notebook. You'll see it on Home, under the icon on your home screen (it may take a day for your phone to change it) and on the game pictures you share. Nothing else changes, and all your games stay as they are.",
    ],
  },
  {
    version: 'v20261221-1803',
    title: 'Your balls, lane pairs, alley notes, and messages that go away',
    items: [
      "Messages at the bottom of the screen now go away on their own after a few seconds; longer ones stay a little longer. Keep a finger on one to read it, or tap × to close it sooner. \"App updated\" still stays until you close it.",
      "Lane number takes a pair: type 13-14 or \"13 and 14\", or type one lane and tap \"Pair: 13-14\" under it. On a pair, the game screen asks which lane you started on, then shows the lane for each frame (the 10th frame is on the second lane, and the next game starts on the other one). Wrong lane? Tap \"On 13 instead\". The session shows how you did on each lane.",
      "My balls, in Settings: save the balls you own, with their weight and cover. When you start a session, pick your strike ball and spare ball with one tap. With What to log: Everything, Which ball lists your own balls. Stats → First ball compares your balls, and your lanes.",
      "Ball care: the app counts the games on each ball and tells you when it is due a surface refresh or an oil extraction, in Settings and in the coach. Tap \"Surface refreshed today\" on the ball once it's done.",
      "Lane notes now open from Home. Mark a whole alley Avoid or Good with a note, write a note on a pair, and see all your alleys in one list. The new session form and the coach remind you before you bowl.",
      "Oil pattern length: type the length in feet under Oil pattern, and the Rule of 31 tells you near which board your ball should turn (42 ft → board 11). The coach mentions it at the start of a game.",
      "The CSV export has two new columns: the oil length and the lane of each frame.",
      "A calmer layout that's easier to read: small grey text is darker in light mode, Home's extra buttons sit in one row of tiles, a small pencil edits a ball on the game summary, Help's questions fold open one at a time, and Settings is grouped into Bowling, App and Your data.",
    ],
  },
  {
    version: 'v20261201-1036',
    title: 'A coach in More details, and pins after a count',
    items: [
      'More details (What to log: Everything) now explains each item twice: once in plain words, and once as "Going further" for when you\'re past the basics. Pin hit tells you which way to move for the hit you pick. The (i) buttons open the longer version.',
      'New in More details: Which ball. Tap Strike ball or Spare ball; it carries over, so you only tap it when you switch. With a few spares logged for each, Stats → Spares compares your spare rate with the two.',
      'How it felt has four more tags: Dropped it early, Pulled it, Off balance and Under pressure. Tap (i) next to it to read what each one means and what to do about it.',
      'Pins only, Feet & arrow and Everything now always show the pins. After a ball entered by its count, you tap the pins still standing, and the app works out the rest. If nothing fell, the ball before gets its pins too.',
      'Score only is gone from What to log: Frame scores does the same job in one tap a ball and keeps your strikes and spares. If you had picked Score only, you are on Frame scores now. "Add a score" on Home and on a session is still there for a game you never logged.',
    ],
  },
  {
    version: 'v20261201-0319',
    title: 'Frame scores and Score only: log a game without tapping pins',
    items: [
      'What to log has a new choice, Frame scores: each ball is one tap on a keypad (X, 9 down to 0, then / for the spare), without saying which pins were left. Your score, strikes, spares and open frames all count.',
      'Didn\'t see which pins were left on one ball? On the pin screens, tap "Not sure which pins? Enter the count" under the pins. Feet and arrow are still saved with that ball. Balls entered by count are left out of your leaves, splits and the spare aim, which need the pins themselves; tap the ball on the scoreboard later to set them.',
      'Another new choice, Score only: instead of each ball, the game screen asks for the final score. Pick it when you start a session, or in the middle of a game (the balls you already logged stay saved). What to log stays as you set it until you pick another choice.',
      'Forgot to log a game? "Add a score" on Home or on a session adds it afterwards. "Save · add another game" lets you type a whole night in a row.',
      'A game with a typed score counts toward your average, high game, series, league handicap and score milestones. Strikes, spares and open frames only count for the balls you logged, so those numbers stay true.',
      'Have the scoresheet later? Open the game and tap "Log the balls instead". You can also change the score, move the game to another date or delete it.',
      'Changing What to log in the middle of a ball now keeps the feet, arrow and details you had set. Tapping the scoreboard to fix an earlier ball, or Undo, no longer loses the ball you were entering.',
      'Fixes: Undo could bring a ball back with pins that were already down; fixing a ball in the 10th frame could change the next ball without asking; adding details to an old game could remove its "Goal reached"; a fix that removes a ball now always asks first, and a pin fix opened from Add details can be cancelled.',
      'The scoreboard\'s small boxes are easier to tap, and "Add details" on the summary only shows when you log feet and arrow.',
    ],
  },
  {
    version: 'v20261120-1446',
    title: 'Calmer text, and a scoreboard that fits small phones',
    items: [
      'Text that does the same job is now the same size on every screen, so screens look calmer and more even.',
      'Lists of numbers, like Lifetime → Your bowling so far: dates and names (your ball, your center) are now the size of their label, and the numbers are a touch smaller.',
      'On smaller phones the game summary shows all 10 frames without scrolling, and buttons like "Another game" and the What to log choices keep their words on one line.',
    ],
  },
  {
    version: 'v20261120-0731',
    title: 'Share a game, frame by frame, and a faster Stats',
    items: [
      'Fix any ball\'s pins, during or after the game: tap the ball on the scoreboard. If a strike was really a 9, the app asks for the frame\'s 2nd ball; if a 9 was really a strike, the extra ball goes. No more undoing back to that ball. After the game it shows the new score before saving.',
      'Next to the pins, "All still up" turns into "Clear" once you tap a pin, to put every pin back down in one tap.',
      'Share a game: tap the share button at the top of a game\'s summary to send a picture of the scorecard (your score, every frame, strikes and spares, and your handicap on league nights) to friends or your team.',
      'Stats → First ball → Frame by frame: your strike % and open frames in each frame, 1 to 10. After 20 games it marks the frames where you do best and worst, and tells you if you start slow or fade late in the game.',
      'Home and Stats open much faster once you have hundreds of games.',
      'After an update, Home now always points you to the latest "What\'s new", even when you skipped an update.',
    ],
  },
  {
    version: 'v20261119-0612',
    title: 'League handicap, more spare stats, and calmer Stats',
    items: [
      'League nights: switch on Settings → League, then mark league nights when you start a session. The app keeps your book average (rounded down, like league sheets) and shows each game and series with your handicap, worked out the way your league does (like 90% of 220). You can type the average from your league sheet instead.',
      'Spares: your spare rate split into single pins, multi-pin spares and splits, and what missed spares cost you in pins a game. Overview mentions it when it\'s worth fixing.',
      'Score chart: a 5-game average line through your games, and how much your scores usually swing.',
      'First ball: how often a strike follows a strike (doubles), and how often you mark in the 10th frame.',
      'Lists of numbers (Personal bests, Best of the month, Your bowling so far, Milestones) now look the same everywhere: the numbers line up in one column, with details in a small line under each name.',
      'Tap a best game or milestone to open that game.',
      'Monthly: each tile shows the change from the month before (like ▲ 24 vs Sep). The full comparison is one tap away.',
      'Lifetime only lists what isn\'t shown elsewhere. Your average and high game stay in Overview → Personal bests.',
      'Filters only show when there\'s something to choose between, and "Clear filters" resets them.',
    ],
  },
  {
    version: 'v20261119-0257',
    title: 'Monthly and lifetime stats, milestones, and moving games',
    items: [
      'Stats → Monthly: pick a month with ‹ › to see its average, high game, strikes and spares, how it compares with the month before, the best games of the month, and a month-by-month chart and table.',
      'Stats → Lifetime: your totals since your first game (games, pins, strikes, spares, turkeys, 200+ games, clean games, splits picked up, centers and your favorite ball), and a score spread showing how often you break 150 and 200.',
      'Milestones: first game, first 150 / 200 game, first turkey, 100 games bowled, a 500 series and more. Lifetime shows the ones you\'ve reached, with the date and a link to the game, and what\'s next up. A game that reaches one says so on its summary.',
      'Logged a game on the wrong day? Open its summary and tap Move to another date. Pick the date, then the session it goes in: one you already have that day, or a new one at the same center and lane.',
      'Changing a session\'s date (Edit on the session screen) now also puts it in the right place among your other sessions, so new high games, your average and goals count it on the right day.',
      'A smoother app icon.',
    ],
  },
  {
    version: 'v20261104-1013',
    title: 'Midnight lanes is now the main theme',
    items: [
      'The app now starts in Midnight lanes: the dark top bar, the wood lane and the alley-style scoreboard. Already using Minimal? You keep it. Switch any time in Settings → Theme.',
      'Each coach reply is now one card, so a few points from the coach read as one message.',
      'Tips are calmer: a plain card with an amber edge, so a few in a row no longer turn the page amber.',
      'Lanes to avoid stand out on Home, under "Bowl at …".',
    ],
  },
  {
    version: 'v20261104-0743',
    title: 'Your own coach, less to fill in and lane notes',
    items: [
      'New Coach tab: a bowling coach that works offline. Before you bowl it tells you where to start and what to work on; during a game it reads your last first balls (the pins you leave say if you hit light or high) and tells you when to move your feet or arrow, by how many boards; after a session it compares the day with your usual.',
      'Tap questions to ask the coach: what line to play, why you keep leaving a pin, how to get more strikes or spares, whether to change your speed, and whether you\'re improving. During a game, the speech bubble next to your score opens it.',
      'Lane notes: mark a lane Avoid or Good, tap what was wrong (ball return, pinsetter, scoring screen, oil, approach) and add a few words. Add one from the session or game summary screen.',
      'Next time, Home shows the lanes to avoid under "Bowl at …", and the session form shows your note as soon as you type the lane number, so you can ask the desk for another lane.',
      'The spare aim learns from you: after a few tries at a pin, it moves up to 2 boards toward where you make it. In Spare practice, Missed is now Left or Right; in a game, a missed spare can say which way it went (optional).',
      'Home: "Bowl at …" starts a session in one tap, with the same center, ball and oil as last time. Add the lane later with the session\'s Edit button if you want it.',
      'New session asks only for the center, the lane and what to log. Date, ball, oil and notes keep last time\'s values under "More details".',
      'What to log: Pins only, Feet & arrow, or Everything. Feet & arrow is the new standard: the game screen no longer shows the breakpoint, pin hit, speed and how it felt. Want them back? Pick Everything in Settings, when you start a session, or at the bottom of the game screen.',
      'Your feet and arrow carry over from the last ball as one line, so the pins and Save fit on the screen. Moved? Tap the arrows next to Feet or Arrow to move a board. Change opens the lane.',
      'No tab bar during a game, bigger pins on larger phones, and the spare aim shows once, under your line.',
      'A spare you haven\'t logged before now starts on the suggested spare aim, not on the line from a different spare.',
    ],
  },
  {
    version: 'v20261031-0622',
    title: 'Strike carry, your moves and a bowling calendar',
    items: [
      'Log just the pins during the game (quick mode is handy for this), then fill in your feet, arrow, breakpoint, pin hit, speed and how it felt from the game summary.',
      'Tap any ball on the summary\'s scoreboard, or Edit next to it in Frame by frame, to change that ball\'s details.',
      '"Add details" steps through every ball without feet or arrow. Each one starts from the line of the ball before it, so you only change what was different. Skip any you don\'t remember.',
      'The pins stay as you entered them, so the score can\'t change by accident. To fix pins, use Undo last ball.',
      'Stats → First ball: "Pocket hits: did they carry?" shows how often your pocket hits are strikes, which pins they leave, and what each leave usually means (the 10 pin: too weak; the 4 pin: too strong).',
      'Session screen: "Your moves" spots when you moved your feet during the session and kept the new spot, and shows your strikes before and after.',
      'Home: sessions are grouped by month, with that month\'s average. Older months fold away.',
      'Stats → Overview: a calendar of the days you bowled, shaded by how each day compared with your average.',
      'Game screen: more room for the pins and lane once you\'ve bowled a few games.',
      'Ball speed is now in km/h. Prefer mph? Switch it in Settings → Ball speed; speeds you already logged are converted.',
    ],
  },
  {
    version: 'v20261029-1641',
    title: 'Spare practice, goals and smarter coaching',
    items: [
      'Spare practice (Home): pick a leave, throw at it, tap Made or Missed, and watch your make rate for each leave over time. Home shows today\'s practice, and Stats shows your practice results next to each leave.',
      'Spare aim: on every spare ball the app suggests where to stand and which arrow to hit, using the 3-6-9 system from your usual strike line. Tap Use to put it on the lane.',
      'Goals (Home): set targets like at least 60% spares or at most 3 open frames a game, measured over your last 10 games. The game summary says when a game gets you there.',
      'Quick mode: "Pins only" on the game screen (or in Settings) saves just the pins, for busy league nights. The spare aim still shows.',
      '"Same as last ball" copies the feet, arrow, breakpoint and speed from your last ball of the same kind.',
      'Stats now has tabs: Overview, First ball, Spares and Feel.',
      'New in Stats: how repeatable your feet and arrow are, scores and strikes by game 1, 2, 3 of a session, strike rate by ball speed, what "Rushed" and other feelings do to your strikes, the average breakpoint for each line, and an oil pattern filter.',
      'Tap a leave in Stats to see the last 8 times you left it, the aim for it, and the line that has worked for you.',
      'Game summary: how the game compares with your average, what you would have scored with every spare, and a link to practice each spare you missed.',
      'Session screen: strikes, spares, open frames, 3-game series and tips for that session, plus a link to your stats at that center. Your session notes show on the game screen as a reminder.',
      'More coaching tips, each saying how much data it is based on. High series is now a personal best.',
      'The backup reminder now also comes up 2 weeks after your last backup, not just after 5 sessions. The spreadsheet export includes your practice tries and session notes.',
    ],
  },
  {
    version: 'v20261029-1523',
    title: 'Minimal is now the main theme',
    items: [
      'Minimal is first in Settings → Theme and is the look the app starts with. Midnight lanes is still there if you want it.',
      'The "App updated" message now stays until you close it with ×, like the other messages.',
    ],
  },
  {
    version: 'v20261029-1322',
    title: 'See your progress, and a Minimal theme',
    items: [
      'Stats → "Are you improving?" compares your first games with your latest ones: average, 1st-ball pins, strikes, spares, 1-pin spares, open frames and pocket hits, each marked Better, Worse or Same.',
      'New Personal bests: high game, best session average, most strikes, strikes in a row and fewest open frames, with the date you set each one.',
      'The score chart can show each session\'s average (smoother than single games) or every game.',
      'Home shows how your average has changed, and the game summary says when you bowl a new high game.',
      'New theme in Settings → Theme: Minimal, with plain colors, the Inter font, and numbers in simple rows.',
      'Messages at the bottom of the screen now stay until you close them with ×.',
      'Approach dots on the lane pictures are now on boards 5, 10, 15, 20, 25, 30 and 35.',
    ],
  },
  {
    version: 'v20261029-0710',
    title: 'Realistic lane guide and update history',
    items: [
      'Help → Reading the lane now shows a full-length lane drawn to scale: approach dots, foul line, guide dots, arrows, where the oil usually ends, range finders and the pins at 60 ft.',
      'Tap that lane to see how your feet, arrow and breakpoint change the ball\'s path.',
      'New "What\'s new" page (Settings → About) with this history of updates.',
      'After each update, Home shows a one-time note linking here.',
    ],
  },
  {
    version: 'v20261029-0655',
    title: 'Version number in Settings',
    items: [
      'Settings → About shows which version you have.',
      'New "Check for updates" button.',
      'Fixed "1 sessions" wording in Settings.',
    ],
  },
  {
    version: 'v20261029-0641',
    title: 'First release',
    items: [
      'Log every ball: pins left standing, feet board, arrow, breakpoint, pin hit, speed and how it felt.',
      'Automatic scoring with a bowling-alley scoreboard, plus a STRIKE!/SPARE! celebration.',
      'Stats: average, strike and spare rates, most common leaves, and your best feet + arrow lines.',
      'Beginner glossary and coaching tips.',
      'Works offline, keeps the screen on while bowling, backups to Drive or email, and spreadsheet (CSV) export.',
    ],
  },
];
