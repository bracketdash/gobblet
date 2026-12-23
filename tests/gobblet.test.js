// Run with: npm test, or node tests/gobblet.test.js   (FUZZ=n for more random games)
"use strict";
const G = require("../gobblet.js");
const { seeded } = require("playset/utils").random;

const { check, eq, done } = require("./check.js").suite();

const hand = (size, to) => ({ from: -1, size, to });
const move = (from, size, to) => ({ from, size, to });
/** Play moves from the start (or a given state), each one checked as legal. */
function playAll(moves, state = G.initialState(), player = 1) {
  for (const m of moves) {
    if (!G.isLegal(state, player, m)) throw new Error("illegal in a test: " + JSON.stringify(m));
    ({ state, player } = G.getNextState(state, player, m));
  }
  return { state, player };
}
/** A board from squares like "o3", "b1o2" (bottom first) or "" (empty). */
function board(...squares) {
  const b = Array(27).fill(".");
  squares.forEach((sq, i) => { for (let k = 0; k < sq.length; k += 2) b[i * 3 + Number(sq[k + 1]) - 1] = sq[k]; });
  return b.join("");
}

/* ---------- MinnieMax on its own: the app's search, with no page ---------- */
const MinnieMax = require("minnie-max");
const timer = global.setTimeout;
global.setTimeout = (fn, ms, ...args) => (ms ? timer(fn, ms, ...args) : setImmediate(fn, ...args));
const rules = {
  getMoves: ({ state, player }) => G.getMoves(state, player),
  getNextState: ({ state, player, move: m }) => G.getNextState(state, player, m),
  getStateScore: ({ state, player, movesRemaining }) => G.getStateScore(state, player, movesRemaining),
  isGameOver: ({ state }) => G.isOver(state),
  getStateKey: ({ state, player }) => state.b + player,
};
function search(state, player, movesAhead, extra = {}) {
  // Exactly movesAhead moves ahead, with no time limit, unless extra gives the effort a time.
  return new MinnieMax({ ...rules, maxMovesAhead: movesAhead, efforts: { medium: Infinity }, ...extra }).getScoredMoves(state, player);
}

/** Plain minimax with no pruning or memory, scoring as MinnieMax does: the slow, obviously right answer. */
function plain(state, toMove, asker, depth) {
  const score = () => G.getStateScore(state, asker, depth) - G.getStateScore(state, G.other(asker), depth);
  if (depth === 0 || G.isOver(state)) return score();
  const moves = G.getMoves(state, toMove);
  if (!moves.length) return score();
  const values = moves.map((m) => { const n = G.getNextState(state, toMove, m); return plain(n.state, n.player, asker, depth - 1); });
  return toMove === asker ? Math.max(...values) : Math.min(...values);
}

(async () => {
  /* ---------- the start ---------- */
  const start = G.initialState();
  eq("an empty board", start.b, ".".repeat(27));
  eq("two of each size in each hand", [G.hand(start.b, "o"), G.hand(start.b, "b")], [[2, 2, 2], [2, 2, 2]]);
  eq("27 first moves: any size on any square", G.getMoves(start, 1).length, 27);
  eq("large pieces first, the middle first", G.getMoves(start, 1)[0], hand(3, 4));

  /* ---------- putting pieces down, and covering ---------- */
  let p = playAll([hand(1, 0)]);
  eq("a small piece goes down", [G.topSize(p.state.b, 0), G.topOwner(p.state.b, 0), p.player], [1, "o", 2]);
  eq("one fewer small piece in hand", G.hand(p.state.b, "o"), [1, 2, 2]);
  p = playAll([hand(1, 0), hand(2, 0)]);
  eq("a bigger piece covers it", [G.topOwner(p.state.b, 0), G.topSize(p.state.b, 0)], ["b", 2]);
  eq("and the stack keeps both", G.stack(p.state.b, 0), [{ size: 1, owner: "o" }, { size: 2, owner: "b" }]);
  check("a piece can't cover one its own size", !G.isLegal(playAll([hand(2, 0)]).state, 2, hand(2, 0)));
  check("or a bigger one", !G.isLegal(playAll([hand(3, 0)]).state, 2, hand(1, 0)));
  p = playAll([hand(1, 0), hand(1, 1), hand(1, 2)]);
  check("a size used up in hand can't be played", !G.isLegal(playAll([hand(1, 3)], p.state, p.player).state, 1, hand(1, 5)));
  eq("and illegal moves change nothing", G.getNextState(start, 1, hand(4, 0)).state, start);

  /* ---------- moving pieces on the board ---------- */
  p = playAll([hand(1, 0), hand(2, 0), hand(3, 4)]);
  check("only the piece on top moves", !G.isLegal(p.state, 2, move(0, 1, 5)) && G.isLegal(p.state, 2, move(0, 2, 5)));
  check("only your own", !G.isLegal(p.state, 2, move(4, 3, 5)));
  check("not to where it is", !G.isLegal(p.state, 2, move(0, 2, 0)));
  check("and not onto a bigger piece", !G.isLegal(p.state, 2, move(0, 2, 4)));
  const lifted = G.getNextState(p.state, 2, move(0, 2, 5)).state;
  eq("lifting it shows the piece it hid", [G.topOwner(lifted.b, 0), G.topSize(lifted.b, 0), G.topSize(lifted.b, 5)], ["o", 1, 2]);
  eq("pieces on the board don't come back to the hand", G.hand(lifted.b, "b"), [2, 1, 2]);

  /* ---------- winning ---------- */
  eq("three across", playAll([hand(1, 0), hand(1, 3), hand(1, 1), hand(1, 4), hand(2, 2)]).state.w, "o");
  eq("three down", playAll([hand(1, 0), hand(1, 1), hand(1, 3), hand(1, 4), hand(2, 6)]).state.w, "o");
  eq("three on a diagonal", playAll([hand(1, 2), hand(1, 1), hand(1, 4), hand(1, 5), hand(2, 6)]).state.w, "o");
  const blocked = playAll([hand(1, 0), hand(1, 3), hand(1, 1), hand(2, 1)]);
  eq("covering a piece breaks a line", [G.topOwner(blocked.state.b, 1), playAll([hand(2, 2)], blocked.state, blocked.player).state.w], ["b", ""]);
  eq("no moves once someone has won", G.getMoves(playAll([hand(1, 0), hand(1, 3), hand(1, 1), hand(1, 4), hand(2, 2)]).state, 2), []);

  /* ---------- what a lift reveals ---------- */
  // Orange shows 0 and 1; blue's medium hides orange's small at 2. Lifting it shows orange's line.
  const reveal = G.stateFor(board("o1", "o2", "o1b2", "", "b3", "", "", "", ""));
  eq("a line under a piece doesn't count yet", reveal.w, "");
  eq("lifting it hands the opponent the win", G.getNextState(reveal, 2, move(2, 2, 6)).state.w, "o");
  eq("even when the lift makes a line of your own", G.getNextState(G.stateFor(board("o1", "o2", "o1b2", "", "b3", "", "", "b1", "")), 2, move(2, 2, 6)).state.w, "o");
  eq("unless the piece lands back on the line, covering part of it", G.getNextState(reveal, 2, move(2, 2, 0)).state.w, "");
  eq("a lift that shows nothing is fine", G.getNextState(G.stateFor(board("o1", "", "b2", "", "", "", "", "", "")), 2, move(2, 2, 5)).state.w, "");

  /* ---------- boards set by hand, and saves ---------- */
  eq("an edited line wins", G.stateFor(board("o3", "o3", "o2", "", "", "", "", "", "")).w, "o");
  eq("garbage becomes a new board", G.normalize({ b: "nope" }), start);
  eq("null", G.normalize(null), start);
  eq("three large of one color is too many", G.normalize({ b: board("o3", "o3", "o3", "", "", "", "", "", "") }), start);
  check("isBoard", G.isBoard(start.b) && !G.isBoard("x".repeat(27)));
  eq("the winner is worked out again", G.normalize({ b: board("b1", "b1", "b2", "", "", "", "", "", ""), w: "o" }).w, "b");
  // One move can leave both players with a line: the one who didn't move wins, orange or blue.
  const twoLines = G.getNextState(G.stateFor(board("b1", "b2", "b1o2", "", "", "", "o3", "o1", "")), 1, move(2, 2, 8)).state;
  eq("orange shows blue's line while making its own: blue wins", twoLines.w, "b");
  eq("and still has when the state is read back", G.normalize(twoLines), twoLines);
  eq("both lines on a board set by hand: the player to move wins", [G.stateFor(twoLines.b, 1).w, G.stateFor(twoLines.b, 2).w], ["o", "b"]);
  eq("whose turn a board looks like", [G.playerToMove(start.b), G.playerToMove(playAll([hand(1, 0)]).state.b)], [1, 2]);

  /* ---------- the scorer ---------- */
  check("a line of two counts", G.promise(board("o1", "o1", "", "", "", "", "", "", ""), "o") > G.promise(board("o1", "", "", "", "", "", "", "b1", ""), "o"));
  eq("pieces still in hand count: two large and two medium", G.promise(start.b, "o"), 2 * 2 + 2);
  eq("a win scores WIN plus the moves left", G.getStateScore({ b: start.b, w: "o" }, 1, 3), G.WIN + 3);

  /* ---------- MinnieMax against a plain search, every move of random positions ---------- */
  const rand = seeded(5);
  const positions = [];
  while (positions.length < 25) {
    let state = G.initialState(), player = 1;
    const plies = 2 + Math.floor(rand() * 8);
    for (let k = 0; k < plies && !G.isOver(state); k++) {
      const moves = G.getMoves(state, player);
      ({ state, player } = G.getNextState(state, player, moves[Math.floor(rand() * moves.length)]));
    }
    if (!G.isOver(state)) positions.push({ state, player });
  }
  let wrong = 0, firstWrong = null;
  for (const { state, player } of positions) {
    const scored = await search(state, player, 3);
    const ok = scored.length === G.getMoves(state, player).length && scored.every(({ move: m, score }) => {
      const n = G.getNextState(state, player, m);
      return score === plain(n.state, n.player, player, 2);
    });
    if (!ok) { wrong++; firstWrong = firstWrong || { b: state.b, player }; }
  }
  eq("every move of " + positions.length + " random positions scored as a plain search does, 3 moves ahead", wrong, 0);
  if (firstWrong) console.log(firstWrong);

  /* ---------- tactics ---------- */
  const twoUp = G.stateFor(board("o2", "o2", "", "b2", "b2", "", "", "", ""));
  eq("takes a win in one", (await search(twoUp, 1, 3))[0].move.to, 2);
  const threat = G.stateFor(board("o2", "o2", "", "b1", "", "", "", "", ""));
  const block = (await search(threat, 2, 3))[0].move;
  const afterBlock = G.getNextState(threat, 2, block).state;
  check("blocks one (on the empty square, or by covering a piece of the line)",
    !G.getMoves(afterBlock, 1).some((m) => G.getNextState(afterBlock, 1, m).state.w === "o"), block);
  check("and knows a win when it sees one", G.outcome((await search(twoUp, 1, 3))[0].score) === "win");
  // Blue can win by covering orange's small piece at 2 with a medium from hand.
  const gobble = G.stateFor(board("b2", "b3", "o1", "", "o3", "", "", "", ""));
  const g = (await search(gobble, 2, 3))[0].move;
  eq("wins by covering a smaller piece", [g.to, g.size > 1, G.getNextState(gobble, 2, g).state.w], [2, true, "b"]);
  // Blue's medium at 2 hides orange's line; moving it anywhere off the line loses at once.
  const careful = (await search(reveal, 2, 3)).filter((m) => m.move.from === 2 && m.move.to !== 0 && m.move.to !== 1);
  check("knows that lifting a piece off a hidden line loses", careful.length > 0 && careful.every((m) => G.outcome(m.score) === "lose"), careful.slice(0, 2));
  // Any win now must outscore a slower one.
  const both = await search(twoUp, 1, 5);
  const now = both.filter((m) => G.getNextState(twoUp, 1, m.move).state.w === "o");
  const later = both.filter((m) => !now.includes(m) && G.outcome(m.score) === "win");
  check("prefers the quicker win", now.length > 0 && later.every((m) => m.score < now[0].score), both.slice(0, 3));

  /* ---------- the app's settings ---------- */
  const started = Date.now();
  const opening = await search(start, 1, 5, { efforts: { medium: 3000 } });
  check("5 moves ahead from the start is quick", opening.length === 27 && opening[0].depth === 5 && Date.now() - started < 3000, Date.now() - started);
  eq("and starts with a large piece in the middle", opening[0].move, hand(3, 4));

  /* ---------- games ---------- */
  const games = Number(process.env.FUZZ) || 30;
  let lost = 0;
  for (let n = 0; n < games; n++) {
    const solverPlays = (n % 2) + 1;
    let state = G.initialState(), player = 1, turns = 0;
    while (!G.isOver(state) && turns++ < 200) {
      const moves = G.getMoves(state, player);
      if (!moves.length) { player = G.other(player); continue; }
      const m = player === solverPlays ? (await search(state, player, 3))[0].move : moves[Math.floor(rand() * moves.length)];
      ({ state, player } = G.getNextState(state, player, m));
    }
    if (state.w !== G.symbolOf(solverPlays)) lost++;
  }
  eq("3 moves ahead, MinnieMax beats random play every time (" + games + " games)", lost, 0);

  {
    /* ---------- the last move, marked on the board ---------- */
    const G = require("../gobblet.js");
    let wrong = 0, found = 0, all = 0;
    for (let g = 0; g < 30; g++) {
      const history = [{ state: G.initialState(), player: 1 }];
      for (let k = 0; k < 60; k++) {
        const { state, player } = history[history.length - 1], moves = G.isOver(state) ? [] : G.getMoves(state, player);
        if (!moves.length) break;
        const m = moves[Math.floor(Math.random() * moves.length)], next = G.getNextState(state, player, m);
        history.push(next);
        const last = G.lastMove(history);
        all++;
        if (last === null || !(last.from === m.from && last.to === m.to)) wrong++;
        else found++;
      }
    }
    eq("the last move is found in random games", wrong, 0);
    check("every time", found === all, { found, all });
    const start = { state: G.initialState(), player: 1 };
    eq("no last move in a new game", G.lastMove([start]), null);
    eq("or when nothing changed", G.lastMove([start, start]), null);
  }

  done();
})();
