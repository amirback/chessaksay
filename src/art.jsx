import React from "react";
export function Logo() {
  return (
    <svg viewBox="0 0 48 48" width="40" fill="currentColor" aria-hidden="true">
      <path
        d="M4 28 12 16l4-2 2-9 5 5 2-6 5 6q14 6 13 25l-5-6 2 9H13q1-8 10-13 6-4 5-10-2 6-10 7l-5 8-5 1ZM15 18l5-1 1-3-5 2ZM10 41h31l2 4H8Z"
        fillRule="evenodd"
      />
    </svg>
  );
}
export function Avatar({ n = 0 }) {
  if (n !== 0)
    return (
      <div
        className="animal"
        style={{
          background: [
            "",
            "#94b9ed",
            "#eab575",
            "#b795ea",
            "#ec97a8",
            "#80ccb4",
          ][n],
        }}
      >
        {["", "🐼", "🦁", "🐺", "🐱", "🐸"][n]}
      </div>
    );
  return (
    <svg viewBox="0 0 60 60" className="animal">
      <rect width="60" height="60" fill="#f2be74" />
      <path
        d="M8 56 14 45 7 36l4-4L8 9l17 9h11l16-9-3 23 5 4-9 10 6 14H9Z"
        fill="#ed7538"
        stroke="#512e27"
        strokeWidth="2.4"
        strokeLinejoin="round"
      />
      <path d="m13 16 3 12 5-7m25-5-7 5 5 7" fill="#653735" />
      <path fill="#fff3d8" d="M10 36q11-6 20 5 11-11 21-5L39 48 30 56 20 46Z" />
      <path
        d="M16 29q3 5 9 5m10 0q6 0 9-5"
        stroke="#382526"
        strokeWidth="3"
        fill="none"
        strokeLinecap="round"
      />
      <path d="M25 39q5-2 10 0l-5 6Z" fill="#382526" />
      <path d="M12 46 26 55 31 60H5ZM48 46 34 55 29 60H55Z" fill="#2e3a48" />
    </svg>
  );
}
export function Piece({ p }) {
  const dark = p.color === "b",
    main = dark ? "#24252a" : "#fffdf6",
    ink = "#141518",
    line = dark ? "#eeeede" : ink;
  const details = { stroke: line, strokeWidth: 2.1, fill: "none" };
  return (
    <svg
      className="piece"
      viewBox="0 0 64 64"
      aria-hidden="true"
      fill={main}
      stroke={ink}
      strokeWidth="2.7"
      strokeLinejoin="round"
      strokeLinecap="round"
    >
      {p.type === "p" ? (
        <>
          <path d="M15 54v-4q0-6 8-10l3-10a10 10 0 1 1 12 0l3 10q8 4 8 10v4Z" />
          <path d="M16 49h32" {...details} />
        </>
      ) : (
        <>
          {p.type === "r" && (
            <>
              <path d="M13 11h8v7h7v-7h8v7h7v-7h8v13l-7 6 1 13 6 6H13l6-6 1-13-7-6Z" />
              <path d="M15 24h34M21 30h22M20 42h24" {...details} />
            </>
          )}
          {p.type === "n" && (
            <>
              <path d="M12 49q2-9 14-16l5-8-9 4-5 7-8-3-1-6 10-12 6-2 1-8 7 6 5-5 2 7q14 7 13 36Z" />
              <path d="M35 15q12 9 10 28M30 26l3-6" {...details} />
              <path d="m19 21 6-4-2 5Z" fill={line} stroke="none" />
              <circle cx="13" cy="29" r="1.5" stroke="none" fill={line} />
            </>
          )}
          {p.type === "b" && (
            <>
              <circle cx="32" cy="10" r="4" />
              <path d="M32 13q-23 16-10 26l-6 10h32l-6-10q13-10-10-26Z" />
              <path d="M32 29l7-9M23 39h18" {...details} />
            </>
          )}
          {p.type === "k" && (
            <>
              <path d="M32 5v13m-6-8h12" strokeWidth="4" />
              <path d="M19 48Q18 41 11 32C3 14 24 13 32 27 40 13 61 14 53 32Q46 41 45 48Z" />
              <path d="M32 27v11m-13 3q13-5 26 0" {...details} />
              <path d="M32 28q-15-14 0-14 15 0 0 14Z" />
            </>
          )}
          {p.type === "q" && (
            <>
              <path d="m10 21 12 11-2-17 10 15 2-18 3 18 10-15-3 17 12-11-10 25 4 4H16l4-4Z" />
              {[
                [9, 19],
                [19, 13],
                [32, 9],
                [46, 13],
                [55, 19],
              ].map(([x, y]) => (
                <circle key={x} cx={x} cy={y} r="3" />
              ))}
              <path d="M19 41q13-4 26 0" {...details} />
            </>
          )}
          <path d="M14 48h36l3 7v1H11v-1Z" />
          {dark && <path d="M15 48h34" {...details} />}
        </>
      )}
    </svg>
  );
}
