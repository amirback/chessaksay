import React, { useState } from "react";
import { Swords, Bot, Users, Trophy } from "lucide-react";

export function Sky() {
  return (
    <div className="sky" aria-hidden="true">
      <div className="cloudscape" />
      <div className="currentSky" />
      <div className="glints">
        {Array.from({ length: 24 }, (_, i) => (
          <i
            key={i}
            style={{
              left: ((i * 37 + 13) % 99) + "%",
              top: ((i * 23 + 1) % 97) + "%",
              animationDelay: -(i % 7) * 0.63 + "s",
              animationDuration: 4 + (i % 5) + "s",
            }}
          />
        ))}
      </div>
    </div>
  );
}
export function Lobby({ start }) {
  const [boop, set] = useState(0);
  return (
    <main className="lobby">
      <div className="stage">
        <h1 className="league">
          <Trophy />
          Аксайская лига
        </h1>
        <div className="champion">
          <button
            type="button"
            onClick={() => set((x) => x + 1)}
            aria-label="Подбросить коня"
            className="bounce"
          >
            <img
              key={boop}
              className={boop ? "hop" : ""}
              draggable="false"
              src="/champion.webp"
              alt="Шахматный конь в короне"
            />
          </button>
          <div className="sticker" key={boop} aria-live="polite">
            {
              ["No more LARP", "Твой ход!", "Шах и мат!", "Аксай, го!"][
                boop % 4
              ]
            }
          </div>
        </div>
      </div>
      <div className="lobbyChoices">
        <button className="battle" onClick={() => start(0)}>
          <Swords />
          Играть онлайн
        </button>
        <button className="duel" onClick={() => start(1)}>
          <Users />С другом
        </button>
        <button className="solo" onClick={() => start(2)}>
          <Bot />С ботом
        </button>
        <p className="tagline">
          В Аксае и так мало развлечений — заходи, хоть в шахматы кого-то унизь.
        </p>
      </div>
    </main>
  );
}
