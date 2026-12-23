const G = window.Gobblet;
const STORAGE_KEY = "gobbletgobblershelper";
const COLOR_CLASS = { o: "ps-dot--orange", b: "ps-dot--blue" };

const boardEl = document.getElementById("board");
const statusEl = document.getElementById("status");
const hintEl = document.getElementById("hint");
const undoEl = document.getElementById("undo");
const turnEl = document.getElementById("switch-turn");
const editEl = document.getElementById("edit");
const clearEl = document.getElementById("clear");
const handEls = { o: document.querySelector('.hand[data-owner="o"] .slots'), b: document.querySelector('.hand[data-owner="b"] .slots') };

let scores = null;    // every move with its score, best first, for the position shown
let picked = null;    // { from, size, owner }: the piece picked up, from the hand (-1) or a square
let squares = [];
const slots = { o: [], b: [] };

/* ---------- the position ---------- */

const current = (minnie) => {
  const { state, player } = minnie.getState();
  return { state: G.normalize(state), player: player === 2 ? 2 : 1 };
};

/** What the board shows: the game, or the board being edited. */
const shown = (minnie) => (minnie.editing ? { state: G.stateFor(minnie.editing.state.b, minnie.editing.player), player: minnie.editing.player } : current(minnie));

/* ---------- the keyboard ---------- */

// Arrow keys go to the next place that can be used, and the keyboard keeps its place when one turns off.
const keys = Playset.grid.keys(boardEl, { cells: () => squares, cols: 3 });

/* ---------- drawing ---------- */

function build() {
  squares = Array.from({ length: G.SQUARES }, (_, i) => {
    const el = document.createElement("button");
    el.type = "button";
    el.className = "ps-plain square";
    el.dataset.i = i;
    boardEl.appendChild(el);
    return el;
  });
  // Each hand: two of each size, largest first.
  for (const owner of ["o", "b"]) {
    for (const size of [3, 3, 2, 2, 1, 1]) {
      const el = document.createElement("button");
      el.type = "button";
      el.className = "ps-plain slot";
      el.dataset.size = size;
      el.dataset.owner = owner;
      el.innerHTML = `<span class="ps-dot ${COLOR_CLASS[owner]} size-${size}"></span>`;
      handEls[owner].appendChild(el);
      slots[owner].push(el);
    }
  }
}

const pieceName = (size, owner) => `${G.SIZE_NAMES[size]} ${G.NAMES[owner].toLowerCase()}`;

function render(minnie) {
  const { state, player } = shown(minnie);
  const { b } = state;
  const s = G.symbolOf(player);
  const drawn = !minnie.editing && minnie.isDrawByRepetition(); // the same position came up a third time
  const over = G.isOver(state) || drawn;
  const won = new Set(state.w ? [].concat(...G.linesOf(b, state.w)) : []);
  const aiTurn = minnie.isAiTurn(); // MinnieMax is choosing its own move
  const best = !minnie.editing && !over && scores ? scores[0].move : null;
  // The suggestion shows until a different piece is picked up.
  const showBest = best && (!picked || (picked.from === best.from && picked.size === best.size));
  const targets = new Set();
  if (picked && !over) {
    for (let to = 0; to < G.SQUARES; to++) if (to !== picked.from && G.fits(minnie.editing ? minnie.editing.state.b : b, picked.size, to)) targets.add(to);
  }

  const last = minnie.editing ? null : G.lastMove(minnie.history);

  squares.forEach((el, i) => {
    const pile = G.stack(b, i);
    const top = pile[pile.length - 1];
    const under = pile.slice(0, -1);
    const isPicked = picked && picked.from === i;
    const isSource = showBest && !picked && best.from === i;
    const isTarget = showBest && best.to === i;
    let html = "";
    // A suggested piece is drawn behind what's there now, so a piece it would cover still shows.
    if (isTarget) html += `<span class="ps-dot ps-dot--ghost ghost ${COLOR_CLASS[s]} size-${best.size} is-suggested"></span>`;
    if (top) html += `<span class="ps-dot piece ${COLOR_CLASS[top.owner]} size-${top.size}${won.has(i) ? " is-won" : ""}${isSource ? " is-suggested" : ""}"></span>`;
    if (under.length) html += `<span class="under" aria-hidden="true">${under.map((p) => `<span class="ps-dot ${COLOR_CLASS[p.owner]}"></span>`).join("")}</span>`;
    el.innerHTML = html;
    el.classList.toggle("picked", !!isPicked);
    el.classList.toggle("last", !!last && (i === last.to || i === last.from));
    el.classList.toggle("target", targets.has(i));
    el.classList.toggle("dim", over && !won.has(i));
    el.disabled = (over || aiTurn) && !minnie.editing;
    const r = Math.floor(i / 3) + 1, c = (i % 3) + 1;
    let label = `Row ${r}, column ${c}: ` + (top ? pieceName(top.size, top.owner) : "empty");
    if (under.length) label += ", over " + under.slice().reverse().map((p) => pieceName(p.size, p.owner)).join(" and ");
    if (last && i === last.to) label += ", last move: to here";
    if (last && i === last.from) label += ", last move: from here";
    if (isPicked) label += ", picked up";
    if (isSource) label += ", the piece to move";
    if (isTarget) label += `, best move: put a ${G.SIZE_NAMES[best.size]} piece here`;
    el.setAttribute("aria-label", label);
  });

  // The hands: what each player still has to put on the board. Of a pair, the first goes first.
  for (const owner of ["o", "b"]) {
    const left = G.hand(minnie.editing ? minnie.editing.state.b : b, owner).slice();
    let pickedShown = false;
    let suggestedShown = false;
    slots[owner].forEach((el) => {
      const size = Number(el.dataset.size);
      const has = left[size - 1] > 0;
      if (has) left[size - 1]--;
      el.classList.toggle("used", !has);
      el.disabled = !has || !(minnie.editing || (owner === s && !over && !aiTurn));
      const isPicked = has && !pickedShown && !!picked && picked.from === -1 && picked.size === size && picked.owner === owner;
      const isSuggested = has && !suggestedShown && !!showBest && !picked && best.from === -1 && best.size === size && owner === s;
      if (isPicked) pickedShown = true;
      if (isSuggested) suggestedShown = true;
      el.classList.toggle("picked", isPicked);
      el.firstChild.classList.toggle("is-suggested", isSuggested);
      el.setAttribute("aria-label", pieceName(size, owner) + (has ? "" : ", on the board") + (isSuggested ? ", the piece to play" : "") + (isPicked ? ", picked up" : ""));
    });
  }

  boardEl.classList.toggle("over", over);
  boardEl.classList.toggle("editing", !!minnie.editing);
  statusEl.classList.toggle("is-over", over);
  if (state.w) statusEl.textContent = `${G.NAMES[state.w]} wins!`;
  else if (drawn) statusEl.textContent = "A draw: the same position came up three times.";
  else statusEl.innerHTML = `<span class="ps-dot ${COLOR_CLASS[s]}"></span>${G.NAMES[s]} to move`;

  hintEl.textContent = hintText(minnie, state, player, over, !minnie.shouldShowBestMove(), aiTurn);
  undoEl.disabled = !minnie.canUndo();
  turnEl.textContent = G.NAMES[G.symbolOf(G.other(player))] + "'s turn instead";
  turnEl.disabled = aiTurn;
  editEl.textContent = minnie.editing ? "Done" : "Edit board";
  editEl.disabled = aiTurn;
  editEl.classList.toggle("ps-btn--primary", !!minnie.editing);
  clearEl.hidden = !minnie.editing;
  keys.keep();
}

function hintText(minnie, state, player, over, playing, aiTurn) {
  if (minnie.editing) {
    return picked
      ? "Now tap a square to put it there."
      : "Tap a piece from either side, then a square to put it there. Tap a square with nothing picked up to take its top piece off. Tap Done when the board matches yours.";
  }
  if (over) return "Undo a move, edit the board or start a new game.";
  if (picked) return "Now tap a square for it. Tap it again to put it back.";
  const me = G.NAMES[G.symbolOf(player)];
  const them = G.NAMES[G.symbolOf(G.other(player))];
  if (!G.getMoves(state, player).length) return `${me} has no move: every piece of theirs is covered, and nothing in hand fits. Hand the turn over.`;
  if (playing) {
    return aiTurn ? `MinnieMax is choosing ${me}'s move…` : "Your move: tap a piece in your hand or on the board, then where it goes.";
  }
  if (!scores) return "Thinking…";
  const { outcome, moves } = MinnieMax.readScore(scores[0], G.WIN);
  const mine = Math.ceil(moves / 2);
  if (outcome === "win") return mine === 1 ? `${me} wins with the ringed move.` : `Best move: the ringed piece to the ringed square. ${me} can force a win in ${mine} moves.`;
  if (outcome === "lose") return `${them} can force a win from here. The ringed move holds out longest.`;
  return `Best move, looking ${scores[0].depth === 1 ? "1 move" : `${scores[0].depth} moves`} ahead: the ringed piece to the ringed square.`;
}

/* ---------- thinking ---------- */

function think(minnie) {
  scores = null;
  render(minnie);
  minnie.getSuggestions().then((moves) => {
    if (!moves) return; // nothing to show, or the board has changed since
    scores = moves;
    render(minnie);
  });
}

/* ---------- moves and tools ---------- */

function play(minnie, move) {
  const { state, player } = current(minnie);
  if (minnie.editing || minnie.isAiTurn() || minnie.isDrawByRepetition() || !G.isLegal(state, player, move)) return false;
  picked = null;
  const next = G.getNextState(state, player, move);
  minnie.pushState(next.state, next.player); // onChange thinks about the new board
  return true;
}

/** A tap on one of the pieces in hand: pick it up, or put it back. */
function tapSlot(minnie, el) {
  if (!minnie.editing && (minnie.isAiTurn() || minnie.isDrawByRepetition())) return;
  const size = Number(el.dataset.size);
  const owner = el.dataset.owner;
  picked = picked && picked.from === -1 && picked.size === size && picked.owner === owner ? null : { from: -1, size, owner };
  render(minnie);
}

/** A tap on a square: put down what's picked up, or pick up the piece on top. */
function tapSquare(minnie, i) {
  if (minnie.editing) return editSquare(minnie, i);
  const { state, player } = current(minnie);
  if (G.isOver(state) || minnie.isDrawByRepetition() || minnie.isAiTurn()) return;
  const s = G.symbolOf(player);
  if (picked && picked.from === i) {
    picked = null;
  } else if (picked && play(minnie, { from: picked.from, size: picked.size, to: i })) {
    return;
  } else if (G.topOwner(state.b, i) === s) {
    picked = { from: i, size: G.topSize(state.b, i), owner: s };
  } else {
    return;
  }
  render(minnie);
}

/** Editing: put the picked-up piece on a square, or take a square's top piece off. */
function editSquare(minnie, i) {
  const b = minnie.editing.state.b;
  if (picked) {
    if (G.fits(b, picked.size, i)) minnie.editing.state.b = G.apply(b, picked.owner, { from: -1, size: picked.size, to: i });
    picked = null;
  } else {
    const size = G.topSize(b, i);
    if (size) minnie.editing.state.b = b.slice(0, i * 3 + size - 1) + "." + b.slice(i * 3 + size);
  }
  render(minnie);
}

/** Hand the turn to the other player without moving anything. */
function switchTurn(minnie) {
  picked = null;
  minnie.switchTurn();
}

function startEditing(minnie) {
  picked = null;
  minnie.startEditing();
}

/** Keep the edited board as a new step, so Undo brings back the old one. */
function stopEditing(minnie) {
  picked = null;
  const { state, player } = minnie.editing;
  minnie.stopEditing(G.stateFor(state.b, player));
}

build();

new MinnieMax({
  el: document.querySelector(".minniemax"),
  localStorageKey: STORAGE_KEY,
  initialState: G.initialState(),
  getMoves: ({ state, player }) => G.getMoves(state, player),
  getNextState: ({ state, player, move }) => G.getNextState(state, player, move),
  getStateScore: ({ state, player, movesRemaining }) => G.getStateScore(state, player, movesRemaining),
  isGameOver: ({ state }) => G.isOver(state),
  getStateKey: ({ state, player }) => state.b + player,
  isValidState: ({ state }) => !!state && G.isBoard(state.b),
  onChange: ({ minnie }) => {
    if (!minnie.editing) picked = null; // the board was redrawn, so a picked-up piece goes back
    think(minnie);
  },
  onReady: ({ minnie }) => {
    boardEl.addEventListener("click", (e) => {
      const square = e.target.closest(".square");
      if (square) tapSquare(minnie, Number(square.dataset.i));
    });
    for (const owner of ["o", "b"]) {
      handEls[owner].addEventListener("click", (e) => {
        const slot = e.target.closest(".slot");
        if (slot && !slot.disabled) tapSlot(minnie, slot);
      });
    }
    undoEl.addEventListener("click", () => minnie.undo());
    turnEl.addEventListener("click", () => switchTurn(minnie));
    editEl.addEventListener("click", () => (minnie.editing ? stopEditing(minnie) : startEditing(minnie)));
    clearEl.addEventListener("click", () => {
      if (!minnie.editing) return;
      minnie.editing.state.b = G.initialState().b;
      picked = null;
      render(minnie);
    });
    window.GobbletApp = {
      minnie, play,
      get scores() { return scores; },
      get editing() { return !!minnie.editing; },
      get picked() { return picked; },
    };
  },
});
