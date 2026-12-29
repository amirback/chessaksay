import { Chess } from "chess.js";
import { bestMove } from "./game";
self.onmessage = ({ data }) => {
  const m = bestMove(new Chess(data.fen), data.level);
  self.postMessage(
    m ? { from: m.from, to: m.to, promotion: m.promotion } : null,
  );
};
