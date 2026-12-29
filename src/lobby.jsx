import React from "react";
import { Music2, Swords, Bot, Users } from "lucide-react";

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
export function Lobby({ start, openMusic, song }) {
  return (
    <main className="lobby">
      <button className="addSong" data-music onClick={openMusic}>
        <Music2 />
        <span>{song || "Своя музыка"}</span>
      </button>
      <div className="stage">
        <h1 className="league">Аксайская лига</h1>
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
