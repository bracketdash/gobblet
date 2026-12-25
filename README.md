# Gobblet Gobblers Trainer

1. Go here: https://bracketdash.github.io/gobblet/
2. Play the game as normal: tap a piece (one in your hand, or one of yours on top of a stack), then the square it goes to. A bigger piece can cover a smaller one, anyone's. Tap a piece again to put it back. Orange goes first. The piece slides over, showing what it hid as it leaves. The last move is marked in yellow, where the piece was and where it went. The arrow at the top right switches between normal and fast animations. (If your device is set to reduce motion, the pieces just change places.)
3. See the best next move: the piece to play is ringed, and a faint, ringed piece shows where it goes, with a forced win (and how soon) when MinnieMax can see one.
4. Pieces hidden under others show as small dots in the corner of their square, so you don't lose track of them.
5. To match a game already in progress, tap Edit board. Tap a piece from either side, then a square to put it there; tap a square with nothing picked up to take its top piece off. Tap Done when the board matches yours. Switch whose turn it is at any time and undo moves (on a phone, with the arrow beside whose turn it is).
6. Or play against MinnieMax: the control bar has a row for each player: P1 for Orange (who moves first) and P2 for Blue. Choose Low, Mid or High in one row and MinnieMax plays that side by itself, thinking that hard; Manual, the default, is you. The best move always shows on your turns (*Highlight best move*, under the rows, stays on): this is for finding good moves, not a replacement for the real game. Choose an effort in both rows to watch MinnieMax play itself.

## How it works

Lifting a piece can show what it was hiding. If that shows the other player three in a row, they win, unless the piece you lifted lands on that line and covers part of it again. Only when they have no line does a line of your own win. If the same position comes up three times, the game is a draw, so two players (or MinnieMax playing both sides) can't go round in circles forever.

The suggestions come from [MinnieMax](https://github.com/bracketdash/minnie-max), which assumes both players play their best, so the suggested move is the one that holds up against the strongest reply. It gets about 1 second to think over a suggestion; when it plays a side, Low, Mid or High gives it about half a second, 1 second or 4.6 seconds, and it looks as many moves ahead as it can in that time. Beyond that it judges a board by the lines each player is building and the big pieces they have showing or still in hand, since only a bigger piece can cover one.

## Built with

[MinnieMax](https://bracketdash.github.io/minnie-max/) does the thinking, spots a draw by repetition and draws the control bar, and [Playset](https://bracketdash.github.io/playset/) draws the page: its stylesheet, the pieces, the help window and the light / dark / system switch. Playset's utils plugin moves between squares with the arrow keys and finds every three in a row. All of it loads from jsDelivr, so the folder is just the page, `app.js` (the page's code), `gobblet.js` (the rules and scoring) and `styles.css`. Open `index.html` straight from disk, or see it live.

Tests: `npm install`, then `npm test`. `tests/gobblet.test.js` checks that the last move is found in random games. It also checks putting pieces down, covering, moving, what a lift reveals, wins, boards set by hand and old saves, checks every move's score against a plain search, and plays random games. `tests/page.test.js` checks that `index.html` asks for the newest copy of each file. Run `npm run stamp` after changing one, so nobody's browser mixes the new page with an old file it had saved.
