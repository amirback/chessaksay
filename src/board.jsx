import React, { useState, useRef, useEffect } from "react";
import { Piece } from "./art";
// Keep pointer handlers current without repainting 64 squares on clock ticks.
export default function Board({ onMove, notify, ...props }) {
  const events = useRef({ onMove, notify });
  React.useLayoutEffect(() => {
    events.current = { onMove, notify };
  });
  const handlers = React.useMemo(
    () => ({
      onMove: (m) => events.current.onMove(m),
      notify: () => events.current.notify?.(),
    }),
    [],
  );
  return <Squares {...props} {...handlers} />;
}
const Squares = React.memo(function Squares({
  board,
  queued = [],
  flip,
  enabled,
  onMove,
  hints,
  theme,
  notify,
}) {
  const [selected, set] = useState(null),
    [promo, promote] = useState(null),
    [drag, lift] = useState(null);
  const start = useRef(),
    root = useRef();
  const fen = board.fen();
  React.useLayoutEffect(() => {
    set(null);
    promote(null);
    lift(null);
    start.current = null;
  }, [fen, flip, enabled]);
  useEffect(() => {
    if (!promo) return;
    const cancel = (e) => {
      if (e.key === "Escape") promote(null);
    };
    window.addEventListener("keydown", cancel);
    return () => window.removeEventListener("keydown", cancel);
  }, [!!promo]);
  const files = flip ? "hgfedcba" : "abcdefgh",
    ranks = flip ? "12345678" : "87654321";
  const legal = React.useMemo(
    () => (selected ? board.moves({ square: selected, verbose: true }) : []),
    [board, selected],
  );
  const last = React.useMemo(
    () => board.history({ verbose: true }).at(-1),
    [board],
  );
  const check = board.inCheck();
  function tryMove(from, to) {
    const valid = (
      from === selected ? legal : board.moves({ square: from, verbose: true })
    ).find((m) => m.to === to);
    if (!valid || valid.captured === "k") return false;
    if (valid.promotion) promote({ from, to });
    else onMove({ from, to });
    set(null);
    return true;
  }
  function press(s) {
    if (!enabled) {
      notify();
      return;
    }
    if (selected && tryMove(selected, s)) return;
    set(selected !== s && board.get(s)?.color === board.turn() ? s : null);
  }
  function down(e, s) {
    if (e.button !== 0 || !enabled || board.get(s)?.color !== board.turn())
      return;
    e.currentTarget.setPointerCapture(e.pointerId);
    start.current = { x: e.clientX, y: e.clientY, s, id: e.pointerId };
  }
  function moving(e) {
    const st = start.current;
    if (
      !st ||
      st.id !== e.pointerId ||
      Math.hypot(e.clientX - st.x, e.clientY - st.y) < 6
    )
      return;
    const rect = root.current.getBoundingClientRect();
    set(st.s);
    lift({ s: st.s, x: e.clientX - rect.left, y: e.clientY - rect.top });
  }
  function released(e, s) {
    start.current = null;
    if (!drag) {
      press(s);
      return;
    }
    const r = root.current.getBoundingClientRect();
    const to =
      files[Math.floor(((e.clientX - r.left) * 8) / r.width)] +
      ranks[Math.floor(((e.clientY - r.top) * 8) / r.height)];
    if (enabled && to?.length === 2) tryMove(drag.s, to);
    lift(null);
  }
  return (
    <div
      className={"board " + theme + (enabled ? " enabled" : "")}
      ref={root}
      onPointerMove={moving}
      onPointerCancel={() => {
        start.current = null;
        lift(null);
      }}
    >
      {[...ranks].map((r, i) =>
        [...files].map((f, j) => {
          const s = f + r,
            p = board.get(s),
            active = selected === s,
            alert = check && p?.type === "k" && p.color === board.turn();
          return (
            <button
              key={s}
              disabled={!!promo}
              aria-label={s}
              className={[
                "square",
                (i + j) % 2 ? "dark" : "light",
                active
                  ? "selected"
                  : last && [last.from, last.to].includes(s)
                    ? "recent"
                    : "",
                alert ? "check" : "",
                queued.some((m) => m.from === s || m.to === s) ? "planned" : "",
              ].join(" ")}
              onPointerDown={(e) => down(e, s)}
              onPointerUp={(e) => released(e, s)}
              onClick={(e) => {
                if (!e.detail) press(s);
              }}
            >
              {queued.some((m) => m.to === s) && (
                <span className="queueNumber">
                  {queued.findIndex((m) => m.to === s) + 1}
                </span>
              )}
              {j === 0 && <span className="rank">{r}</span>}
              {i === 7 && <span className="file">{f}</span>}
              {p && s !== drag?.s && <Piece p={p} />}
              {hints && legal.some((m) => m.to === s) && (
                <i className={p ? "take" : "dot"} />
              )}
            </button>
          );
        }),
      )}
      {drag && board.get(drag.s) && (
        <div className="drag" style={{ left: drag.x, top: drag.y }}>
          <Piece p={board.get(drag.s)} />
        </div>
      )}
      {promo && (
        <div className="promotion" onClick={() => promote(null)}>
          {["q", "r", "b", "n"].map((type) => (
            <button
              key={type}
              aria-label={
                { q: "Ферзь", r: "Ладья", b: "Слон", n: "Конь" }[type]
              }
              onClick={() => onMove({ ...promo, promotion: type })}
            >
              <Piece p={{ type, color: board.turn() }} />
            </button>
          ))}
        </div>
      )}
    </div>
  );
});
