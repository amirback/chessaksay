import { timeoutResult, drawReason } from "./rules.js";
import { Chess } from "chess.js";
export const modes = [
  ["1+0", "1+1", "2+1"],
  ["3+0", "3+2", "5+0"],
  ["10+0", "15+10", "30+0"],
];
export const fmt = (t) =>
  t.endsWith("+0") ? parseInt(t) + " мин" : t.replace("+", " + ");
export const timeText = (t) => {
  let n = Math.ceil(Math.max(0, t) / 1000);
  return [Math.floor(n / 60), n % 60]
    .map((i) => String(i).padStart(2, "0"))
    .join(":");
};
export function position(moves = [], index = moves.length) {
  const board = new Chess();
  for (const m of moves.slice(0, index)) board.move(m);
  return board;
}
// Keep the latest position immutable, replay only the new ply on live updates.
export function viewPosition(moves = [], view, cache) {
  const key = moves.slice(0, view).join(" ");
  if (cache.key === key) return cache.board;
  const next = view > 0 && cache.key === moves.slice(0, view - 1).join(" ");
  const board = next ? new Chess(cache.board.fen()) : position(moves, view);
  if (next) board.move(moves[view - 1]);
  cache.key = key;
  cache.board = board;
  return board;
}
export const pieceValues = { p: 100, n: 320, b: 335, r: 500, q: 900, k: 0 };
export function bestMove(board, level) {
  const options = board.moves({ verbose: true });
  if (!options.length) return;
  const random = (arr) => arr[Math.floor(Math.random() * arr.length)];
  if (level === 0 && Math.random() < 0.75) return random(options);
  const rank = (m) =>
    (pieceValues[m.captured] || 0) +
    (pieceValues[m.promotion] || 0) +
    (m.san.endsWith("#") ? 1e6 : m.san.endsWith("+") ? 32 : 0);
  const scores = options.map((m) => {
    const center =
      7 -
      Math.abs(m.to.charCodeAt(0) - 100.5) -
      Math.abs(Number(m.to[1]) - 4.5);
    let value =
      rank(m) +
      Math.random() * [170, 60, 18][level] +
      center * 5 +
      (m.isKingsideCastle() || m.isQueensideCastle() ? 65 : 0);
    if (level === 2) {
      board.move(m);
      const replies = board.moves({ verbose: true });
      value -= Math.max(0, ...replies.map(rank));
      if (m.piece === "q" && board.moveNumber() < 5) value -= 40;
      if ("nb".includes(m.piece) && "18".includes(m.from[1])) value += 22;
      board.undo();
    }
    return { m, value };
  });
  return scores.sort((a, b) => b.value - a.value)[0].m;
}
export function localMove(g, move) {
  const board = g.fen ? new Chess(g.fen) : position(g.moves),
    c = board.turn(),
    t = c + "t",
    now = Date.now();
  if (g.result) return g;
  if (g.local && now - g.stamp >= g[t])
    return {
      ...g,
      [t]: 0,
      result: timeoutResult(g.fen, c),
      reason: "Время вышло",
    };
  let m;
  try {
    m = board.move(move);
  } catch {
    return g;
  }
  const positionKey = () => board.fen().split(" ").slice(0, 4).join(" ");
  const positions =
    m.piece === "p" || m.captured
      ? []
      : g.repetitions || [new Chess().fen().split(" ").slice(0, 4).join(" ")];
  const key = positionKey();
  const result = board.isCheckmate()
    ? c
    : board.isDraw() || positions.filter((x) => x === key).length >= 2
      ? "d"
      : null;
  return {
    ...g,
    fen: board.fen(),
    repetitions: [...positions, key],
    moves: [...g.moves, m.san],
    turn: board.turn(),
    [t]:
      Math.max(0, g[t] - Math.max(0, now - g.stamp)) +
      1000 * Number(g.mode.split("+")[1]),
    stamp: now,
    result,
    reason: result === "d" ? drawReason(board) : result ? "Мат" : "",
  };
}
