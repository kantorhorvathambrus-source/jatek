// Legjobb idők mentése. Privát böngészésben a localStorage hibát dobhat, ezért try/catch.
const key = (id) => `akadalypalya.best.${id}`;

export function getBest(id) {
  try {
    const v = Number(localStorage.getItem(key(id)));
    return v > 0 ? v : null;
  } catch { return null; }
}

// Igazat ad vissza, ha ez új rekord.
export function saveBest(id, seconds) {
  const best = getBest(id);
  if (best !== null && best <= seconds) return false;
  try { localStorage.setItem(key(id), String(seconds)); } catch { /* mentés nélkül is játszható */ }
  return true;
}
