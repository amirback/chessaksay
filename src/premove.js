import { Chess } from "chess.js";

// Show the player's hypothetical position while waiting for the other side.
// Never submit this position. Each move is checked again on the real board.
export function preview(board, side, moves) {
  const fields = board.fen().split(" ");
  fields[1] = side;
  fields[3] = "-";
  let next = new Chess(fields.join(" "));
  for (const m of moves) {
    try {
      next.move(m);
    } catch {
      return null;
    }
    const f = next.fen().split(" ");
    f[1] = side;
    f[3] = "-";
    next = new Chess(f.join(" "));
  }
  return next;
}
export function allowed(board, m) {
  return board
    .moves({ square: m.from, verbose: true })
    .some((x) => x.to === m.to && x.promotion === m.promotion);
}
