/* Gobblet Gobblers rules and scoring for MinnieMax, shared by the page and the tests.
 *
 * Each player has six pieces, two of each size (1 small, 2 medium, 3 large). A turn is
 * one of: put a piece from your hand on a square, or move one of your pieces that's on
 * top of a stack to another square. Either way it can go on an empty square or over a
 * smaller piece (anyone's), which it hides. Three of your pieces showing in a row wins.
 *
 * A state is { b, w }:
 *   b  27 characters, 3 per square (row by row): the small, medium and large slots, each
 *      "." empty, "o" orange or "b" blue. A stack only ever grows by size, so the slots
 *      say the whole stack: the biggest piece there is the one on top.
 *   w  the winner, "o" or "b", or "" while nobody has won
 * Player 1 plays orange and moves first; player 2 plays blue.
 * A move is { from, size, to }: from is -1 for a piece from the hand, or the square it leaves.
 *
 * Lifting a piece can show what it hid. If that shows the opponent three in a row, they win,
 * unless the piece lands on that line and covers part of it; this is checked once the piece
 * has landed. Only when the opponent has no line does a line of your own win.
 *
 * A win scores WIN plus the moves left to look ahead, so a sooner win scores higher. Short
 * of that, a position scores by the lines each player is building and the big pieces they
 * have showing or still to play, since only a bigger piece can cover one.
 */
(function (root) {
  "use strict";

  const Grid = typeof Playset !== "undefined" ? Playset.grid : require("playset/utils").grid;

  const SQUARES = 9;
  const SIZES = [1, 2, 3];
  const PER_SIZE = 2;
  const WIN = 1000;
  const SYMBOLS = { 1: "o", 2: "b" };
  const NAMES = { o: "Orange", b: "Blue" };
  const SIZE_NAMES = { 1: "small", 2: "medium", 3: "large" };
  const LINES = Grid.lines(3, 3);
  /** The middle first, then corners, then edges: good moves come up sooner, so the search prunes more. */
  const ORDER = [4, 0, 2, 6, 8, 1, 3, 5, 7];
  const LINE_WEIGHTS = [0, 1, 6];

  const symbolOf = (player) => SYMBOLS[player];
  const other = (player) => (player === 1 ? 2 : 1);
  const otherSymbol = (s) => (s === "o" ? "b" : "o");

  function initialState() {
    return { b: ".".repeat(SQUARES * 3), w: "" };
  }

  /** The size of the piece on top of a square, or 0 when it's empty. */
  function topSize(b, i) {
    for (let size = 3; size >= 1; size--) if (b[i * 3 + size - 1] !== ".") return size;
    return 0;
  }

  /** Whose piece is on top of a square: "o", "b" or "" when it's empty. */
  function topOwner(b, i) {
    const size = topSize(b, i);
    return size ? b[i * 3 + size - 1] : "";
  }

  /** A square's pieces, bottom first, as [{ size, owner }]. */
  function stack(b, i) {
    const out = [];
    for (const size of SIZES) if (b[i * 3 + size - 1] !== ".") out.push({ size, owner: b[i * 3 + size - 1] });
    return out;
  }

  /** How many of each size a player still has in hand: [small, medium, large]. */
  function hand(b, s) {
    const left = [PER_SIZE, PER_SIZE, PER_SIZE];
    for (let i = 0; i < b.length; i++) if (b[i] === s) left[i % 3]--;
    return left;
  }

  /** Whose piece shows on each square: "o", "b" or "" (empty). */
  function tops(b) {
    const out = new Array(SQUARES);
    for (let i = 0, j = 0; i < SQUARES; i++, j += 3) out[i] = b[j + 2] !== "." ? b[j + 2] : b[j + 1] !== "." ? b[j + 1] : b[j] !== "." ? b[j] : "";
    return out;
  }

  /** The lines a symbol shows from end to end. */
  function linesOf(b, s, top = tops(b)) {
    return LINES.filter((line) => top[line[0]] === s && top[line[1]] === s && top[line[2]] === s);
  }

  const isOver = (state) => !!state.w;

  /** Can a piece of this size go on this square (empty, or a smaller piece on top)? */
  const fits = (b, size, to) => topSize(b, to) < size;

  function getMoves(state, player) {
    if (isOver(state)) return [];
    const { b } = state;
    const s = symbolOf(player);
    const moves = [];
    const left = hand(b, s);
    // Big pieces first: they can go more places and cover more.
    for (const size of [3, 2, 1]) {
      if (left[size - 1] > 0) for (const to of ORDER) if (fits(b, size, to)) moves.push({ from: -1, size, to });
      for (const from of ORDER) {
        if (topSize(b, from) !== size || topOwner(b, from) !== s) continue;
        for (const to of ORDER) if (to !== from && fits(b, size, to)) moves.push({ from, size, to });
      }
    }
    return moves;
  }

  /** Who has won once `s` has finished a move: a line it showed the opponent comes first. */
  function winnerAfter(b, s) {
    const top = tops(b);
    const them = otherSymbol(s);
    if (linesOf(b, them, top).length) return them;
    return linesOf(b, s, top).length ? s : "";
  }

  /** The board once a move is made (no checks). */
  function apply(b, s, { from, size, to }) {
    const chars = b.split("");
    if (from >= 0) chars[from * 3 + size - 1] = ".";
    chars[to * 3 + size - 1] = s;
    return chars.join("");
  }

  /** Is this move allowed for this player here? */
  function isLegal(state, player, move) {
    if (!move || isOver(state)) return false;
    const { from, size, to } = move;
    const s = symbolOf(player);
    if (!SIZES.includes(size) || !(to >= 0 && to < SQUARES) || from === to) return false;
    if (from === -1) { if (hand(state.b, s)[size - 1] < 1) return false; }
    else if (!(from >= 0 && from < SQUARES) || topSize(state.b, from) !== size || topOwner(state.b, from) !== s) return false;
    return fits(state.b, size, to);
  }

  function getNextState(state, player, move) {
    if (!isLegal(state, player, move)) return { state, player };
    const s = symbolOf(player);
    const b = apply(state.b, s, move);
    return { state: { b, w: winnerAfter(b, s) }, player: other(player) };
  }

  /**
   * A state for a board set by hand with `player` to move, the winner worked out. The other
   * player made the last move, so if both have a line, the player to move wins.
   */
  function stateFor(b, player = 1) {
    return { b, w: winnerAfter(b, symbolOf(other(player))) };
  }

  /** Is this a board that can happen: 27 slots, and no more than two of each size each? */
  function isBoard(b) {
    if (typeof b !== "string" || b.length !== SQUARES * 3 || !/^[.ob]+$/.test(b)) return false;
    return hand(b, "o").every((n) => n >= 0) && hand(b, "b").every((n) => n >= 0);
  }

  /**
   * A saved state from an older or broken copy: keep what makes sense, or start fresh.
   * A winner who has a line stays the winner, as one move can leave both players with one.
   */
  function normalize(state) {
    if (!state || typeof state !== "object" || !isBoard(state.b)) return initialState();
    if ((state.w === "o" || state.w === "b") && linesOf(state.b, state.w).length) return { b: state.b, w: state.w };
    return stateFor(state.b);
  }

  /** How promising the board looks for one symbol. */
  function promise(b, s) {
    const top = tops(b);
    let score = 0;
    for (const line of LINES) {
      let mine = 0, theirs = 0;
      for (const i of line) {
        if (top[i] === s) mine++;
        else if (top[i]) theirs++;
      }
      if (!theirs) score += LINE_WEIGHTS[mine];
    }
    // Large pieces showing can't be covered, and large pieces in hand can cover anything.
    const left = hand(b, s);
    for (let i = 0; i < SQUARES; i++) if (b[i * 3 + 2] === s) score += 2;
    return score + left[2] * 2 + left[1];
  }

  /** MinnieMax's scorer: what the position is worth to `player`. */
  function getStateScore(state, player, movesRemaining) {
    const s = symbolOf(player);
    if (state.w) return state.w === s ? WIN + movesRemaining : 0;
    return promise(state.b, s);
  }

  /** What a score from MinnieMax means for the player it was asked for. */
  function outcome(score) {
    if (score >= WIN) return "win";
    if (score <= -WIN) return "lose";
    return "even";
  }

  /** Whose turn a board looks like: orange moves first, so it's orange's when they have no more out. */
  function playerToMove(b) {
    const out = (s) => [...b].filter((c) => c === s).length;
    return out("o") > out("b") ? 2 : 1;
  }

  /**
   * The move that led to the last step of a game, to mark it on the board. null when there isn't one
   * to show: a new game, or a board that was edited.
   */
  function lastMove(history) {
    const [before, now] = history.length > 1 ? history.slice(-2) : [];
    if (!before) return null;
    const state = normalize(before.state);
    const move = getMoves(state, before.player).find((m) => getNextState(state, before.player, m).state.b === now.state.b);
    return move || null;
  }

  const api = {
    SQUARES, SIZES, PER_SIZE, WIN, NAMES, SIZE_NAMES, LINES, initialState, topSize, topOwner, tops, stack, hand,
    linesOf, isOver, fits, getMoves, winnerAfter, apply, isLegal, getNextState, stateFor, isBoard, normalize,
    promise, getStateScore, outcome, playerToMove, symbolOf, other, otherSymbol, lastMove,
  };
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.Gobblet = api;
})(typeof globalThis !== "undefined" ? globalThis : this);
