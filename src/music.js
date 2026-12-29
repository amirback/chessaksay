// Store only the local user's track, never send it to the game server.
export function library(action, file) {
  return new Promise((resolve, reject) => {
    const opening = indexedDB.open("horst-player", 1);
    opening.onupgradeneeded = () => opening.result.createObjectStore("music");
    opening.onerror = () => reject(opening.error);
    opening.onsuccess = () => {
      const db = opening.result;
      const tx = db.transaction(
        "music",
        action === "load" ? "readonly" : "readwrite",
      );
      const store = tx.objectStore("music");
      const request =
        action === "load"
          ? store.get("track")
          : action === "save"
            ? store.put(file, "track")
            : store.delete("track");
      tx.oncomplete = () => {
        db.close();
        resolve(request.result);
      };
      tx.onabort = () => {
        db.close();
        reject(tx.error);
      };
    };
  });
}
export function trackURL(file) {
  const ext = file.name.split(".").pop().toLowerCase();
  const type =
    {
      mp3: "audio/mpeg",
      m4a: "audio/mp4",
      aac: "audio/aac",
      wav: "audio/wav",
      ogg: "audio/ogg",
      flac: "audio/flac",
    }[ext] || file.type;
  return {
    name: file.name,
    url: URL.createObjectURL(file.slice(0, file.size, type)),
    file,
  };
}
