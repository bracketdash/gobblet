const G = window.Gobblet;
const STORAGE_KEY = "gobbletgobblershelper";
const COLOR_CLASS = { o: "ps-dot--orange", b: "ps-dot--blue" };

const boardEl = document.getElementById("board");
const statusEl = document.getElementById("status");
const hintEl = document.getElementById("hint");
const turnEl = document.getElementById("switch-turn");
const editEl = document.getElementById("edit");
const clearEl = document.getElementById("clear");
const handEls = { o: document.querySelector('.hand[data-owner="o"] .slots'), b: document.querySelector('.hand[data-owner="b"] .slots') };

let scores = null;    // every move with its score, best first, for the position shown
let editing = null;   // { b, player, top, length } while the board is being edited
let picked = null;    // { from, size, owner }: the piece picked up, from the hand (-1) or a square
let squares = [];
const slots = { o: [], b: [] };

/* ---------- the position ---------- */

const current = (minnie) => {
  const { state, player } = minnie.getState();
  return { state: G.normalize(state), player: player === 2 ? 2 : 1 };
};

/** What the board shows: the game, or the board being edited. */
const shown = (minnie) => (editing ? { state: G.stateFor(editing.b, editing.player), player: editing.player } : current(minnie));

/* ---------- the keyboard's place ---------- */

// A square can't hold the keyboard's focus while it's disabled (once played, or on MinnieMax's
// turn), so the last one used with the keyboard is remembered, and gets the focus back.
let keyboardAt = null;
boardEl.addEventListener("keydown", (e) => { keyboardAt = e.target; });
document.addEventListener("focusin", (e) => { if (keyboardAt) keyboardAt = boardEl.contains(e.target) ? e.target : null; });
document.addEventListener("pointerdown", () => { keyboardAt = null; });

/** If the focus was lost from the board, give it to the nearest square that can take it. */
function keepKeyboardPlace(els, cols) {
  const at = els.indexOf(keyboardAt);
  const now = document.activeElement;
  if (at < 0 || (now && now !== document.body && !now.disabled)) return;
  const far = (i) => Math.hypot(Math.floor(i / cols) - Math.floor(at / cols), (i % cols) - (at % cols));
  let to = -1;
  els.forEach((el, i) => { if (!el.disabled && el.tabIndex >= 0 && (to < 0 || far(i) < far(to))) to = i; });
  if (to >= 0) els[to].focus({ preventScroll: true });
}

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

/** What the best move's score means for the player making it, and how soon. */
function verdict(entry) {
  const kind = G.outcome(entry.score);
  const plies = kind === "even" ? 0 : entry.depth - (Math.abs(entry.score) - G.WIN);
  return { kind, plies };
}

function render(minnie) {
  const { state, player } = shown(minnie);
  const { b } = state;
  const s = G.symbolOf(player);
  const drawn = !editing && minnie.isDrawByRepetition(); // the same position came up a third time
  const over = G.isOver(state) || drawn;
  const won = new Set(state.w ? [].concat(...G.linesOf(b, state.w)) : []);
  const aiTurn = !editing && minnie.isAiTurn(); // MinnieMax is choosing its own move
  const best = !editing && !over && scores && scores.length ? scores[0].move : null;
  // The suggestion shows until a different piece is picked up.
  const showBest = best && (!picked || (picked.from === best.from && picked.size === best.size));
  const targets = new Set();
  if (picked && !over) {
    for (let to = 0; to < G.SQUARES; to++) if (to !== picked.from && G.fits(editing ? editing.b : b, picked.size, to)) targets.add(to);
  }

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
    el.classList.toggle("target", targets.has(i));
    el.classList.toggle("dim", over && !won.has(i));
    el.disabled = (over || aiTurn) && !editing;
    const r = Math.floor(i / 3) + 1, c = (i % 3) + 1;
    let label = `Row ${r}, column ${c}: ` + (top ? pieceName(top.size, top.owner) : "empty");
    if (under.length) label += ", over " + under.slice().reverse().map((p) => pieceName(p.size, p.owner)).join(" and ");
    if (isPicked) label += ", picked up";
    if (isSource) label += ", the piece to move";
    if (isTarget) label += `, best move: put a ${G.SIZE_NAMES[best.size]} piece here`;
    el.setAttribute("aria-label", label);
  });

  // The hands: what each player still has to put on the board. Of a pair, the first goes first.
  for (const owner of ["o", "b"]) {
    const left = G.hand(editing ? editing.b : b, owner).slice();
    let pickedShown = false;
    let suggestedShown = false;
    slots[owner].forEach((el) => {
      const size = Number(el.dataset.size);
      const has = left[size - 1] > 0;
      if (has) left[size - 1]--;
      el.classList.toggle("used", !has);
      el.disabled = !has || !(editing || (owner === s && !over && !aiTurn));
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
  boardEl.classList.toggle("editing", !!editing);
  statusEl.classList.toggle("is-over", over);
  if (state.w) statusEl.textContent = `${G.NAMES[state.w]} wins!`;
  else if (drawn) statusEl.textContent = "A draw: the same position came up three times.";
  else statusEl.innerHTML = `<span class="ps-dot ${COLOR_CLASS[s]}"></span>${G.NAMES[s]} to move`;

  hintEl.textContent = hintText(state, player, over, !minnie.shouldShowBestMove(), aiTurn);
  turnEl.textContent = G.NAMES[G.symbolOf(G.other(player))] + "'s turn instead";
  turnEl.disabled = aiTurn;
  editEl.textContent = editing ? "Done" : "Edit board";
  editEl.disabled = aiTurn;
  editEl.classList.toggle("ps-btn--primary", !!editing);
  clearEl.hidden = !editing;
  keepKeyboardPlace(squares, 3);
}

function hintText(state, player, over, playing, aiTurn) {
  if (editing) {
    return picked
      ? "Now tap a square to put it there."
      : "Tap a piece from either side, then a square to put it there. Tap a square with nothing picked up to take its top piece off. Tap Done when the board matches yours.";
  }
  if (over) return "Undo a move, edit the board or start a new game.";
  if (picked) return "Now tap a square for it. Tap it again to put it back.";
  const me = G.NAMES[G.symbolOf(player)];
  const them = G.NAMES[G.symbolOf(G.other(player))];
  if (playing) {
    if (!G.getMoves(state, player).length) return `${me} has no move: every piece of theirs is covered, and nothing in hand fits. Hand the turn over.`;
    return aiTurn ? `MinnieMax is choosing ${me}'s move…` : "Your move: tap a piece in your hand or on the board, then where it goes.";
  }
  if (!scores) return "Thinking…";
  if (!scores.length) return `${me} has no move: every piece of theirs is covered, and nothing in hand fits. Hand the turn over.`;
  const { kind, plies } = verdict(scores[0]);
  const mine = Math.ceil(plies / 2);
  if (kind === "win") return mine === 1 ? `${me} wins with the ringed move.` : `Best move: the ringed piece to the ringed square. ${me} can force a win in ${mine} moves.`;
  if (kind === "lose") return `${them} can force a win from here. The ringed move holds out longest.`;
  return `Best move, looking ${scores[0].depth === 1 ? "1 move" : `${scores[0].depth} moves`} ahead: the ringed piece to the ringed square.`;
}

/* ---------- thinking ---------- */

function think(minnie) {
  scores = null;
  render(minnie);
  if (editing || !minnie.shouldShowBestMove()) return; // "Highlight best move" is off, or MinnieMax is to move
  const { state, player } = current(minnie);
  if (G.isOver(state) || minnie.isDrawByRepetition()) return;
  minnie.getScoredMoves(state, player).then((scored) => {
    if (!scored || editing || !minnie.shouldShowBestMove()) return; // the board changed while it was waiting to think
    scores = scored;
    render(minnie);
  });
}

/* ---------- moves and tools ---------- */

function play(minnie, move) {
  const { state, player } = current(minnie);
  if (editing || minnie.isAiTurn() || minnie.isDrawByRepetition() || !G.isLegal(state, player, move)) return false;
  picked = null;
  const next = G.getNextState(state, player, move);
  minnie.pushState(next.state, next.player); // onChange thinks about the new board
  return true;
}

/** A tap on one of the pieces in hand: pick it up, or put it back. */
function tapSlot(minnie, el) {
  if (!editing && (minnie.isAiTurn() || minnie.isDrawByRepetition())) return;
  const size = Number(el.dataset.size);
  const owner = el.dataset.owner;
  picked = picked && picked.from === -1 && picked.size === size && picked.owner === owner ? null : { from: -1, size, owner };
  render(minnie);
}

/** A tap on a square: put down what's picked up, or pick up the piece on top. */
function tapSquare(minnie, i) {
  if (editing) return editSquare(minnie, i);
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
  const b = editing.b;
  if (picked) {
    if (G.fits(b, picked.size, i)) editing.b = G.apply(b, picked.owner, { from: -1, size: picked.size, to: i });
    picked = null;
  } else {
    const size = G.topSize(b, i);
    if (size) editing.b = b.slice(0, i * 3 + size - 1) + "." + b.slice(i * 3 + size);
  }
  render(minnie);
}

/** Hand the turn to the other player without moving anything. */
function switchTurn(minnie) {
  picked = null;
  if (editing) {
    editing.player = G.other(editing.player);
    return render(minnie);
  }
  const { state, player } = current(minnie);
  minnie.replaceState(state, G.other(player));
}

function startEditing(minnie) {
  const { state, player } = current(minnie);
  picked = null;
  editing = { b: state.b, player, top: minnie.getState(), length: minnie.history.length };
  think(minnie);
}

/** Keep the edited board as a new step, so Undo brings back the old one. */
function stopEditing(minnie) {
  const { b, player } = editing;
  const { state, player: was } = current(minnie);
  editing = null;
  picked = null;
  if (b !== state.b) minnie.pushState(G.stateFor(b, player), player);
  else if (player !== was) minnie.replaceState(G.stateFor(b, player), player);
  else if (minnie.isAiTurn()) minnie.replaceState(state, player); // nothing changed, but MinnieMax was given this side meanwhile
  else think(minnie); // nothing changed: just show the advice again
}

/** Arrow keys move around the board. */
function moveFocus(e) {
  const i = squares.indexOf(e.target);
  if (i < 0) return;
  const to = Playset.grid.arrow(i, e.key, 3, 3);
  if (to < 0) return;
  e.preventDefault();
  if (to !== i) squares[to].focus();
}

build();

new MinnieMax({
  el: document.querySelector(".minniemax"),
  localStorageKey: STORAGE_KEY,
  initialState: G.initialState(),
  getMoves: ({ state, player }) => G.getMoves(state, player),
  getNextState: ({ state, player, move }) => G.getNextState(state, player, move),
  getStateScore: ({ state, player, movesRemaining }) => G.getStateScore(state, player, movesRemaining),
  isGameOver: ({ state }) => !!editing || G.isOver(state), // MinnieMax waits while the board is being edited
  getStateKey: ({ state, player }) => state.b + player,
  isValidState: ({ state }) => !!state && G.isBoard(state.b),
  onChange: ({ minnie }) => {
    // Undo and New Game drop an unfinished edit; changing how far to think keeps it.
    if (editing && (minnie.history.length !== editing.length || minnie.getState() !== editing.top)) editing = null;
    if (!editing) picked = null; // the board was redrawn, so a picked-up piece goes back
    think(minnie);
  },
  onReady: ({ minnie }) => {
    boardEl.addEventListener("click", (e) => {
      const square = e.target.closest(".square");
      if (square) tapSquare(minnie, Number(square.dataset.i));
    });
    boardEl.addEventListener("keydown", moveFocus);
    for (const owner of ["o", "b"]) {
      handEls[owner].addEventListener("click", (e) => {
        const slot = e.target.closest(".slot");
        if (slot && !slot.disabled) tapSlot(minnie, slot);
      });
    }
    turnEl.addEventListener("click", () => switchTurn(minnie));
    editEl.addEventListener("click", () => (editing ? stopEditing(minnie) : startEditing(minnie)));
    clearEl.addEventListener("click", () => {
      if (!editing) return;
      editing.b = G.initialState().b;
      picked = null;
      render(minnie);
    });
    window.GobbletApp = {
      minnie, play,
      get scores() { return scores; },
      get editing() { return !!editing; },
      get picked() { return picked; },
    };
  },
});
