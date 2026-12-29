import { Chess } from "chess.js";
export function timeoutResult(fen, turn) {
  const opp = turn === "w" ? "b" : "w";
  const pieces = new Chess(fen || undefined).board().flat().filter(Boolean);
  const material = pieces.filter((p) => p.color === opp && p.type !== "k");
  return !material.length ||
    (material.length === 1 &&
      "bn".includes(material[0].type) &&
      pieces.length === 3)
    ? "d"
    : opp;
}
export function drawReason(board) {
  return board.isStalemate()
    ? "Пат"
    : board.isInsufficientMaterial()
      ? "Недостаточно фигур"
      : board.isDrawByFiftyMoves()
        ? "Правило 50 ходов"
        : "Повторение позиции";
}
