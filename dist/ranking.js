const KEY = "dragandfit_ranking_v1";
const MAX_ENTRIES = 100;
export function loadRanking() {
  const raw = localStorage.getItem(KEY);
  if (!raw)
    return { entries: [] };
  try {
    const parsed = JSON.parse(raw);
    if (!parsed || !Array.isArray(parsed.entries))
      return { entries: [] };
    return { entries: parsed.entries.filter(isEntry).slice(0, MAX_ENTRIES) };
  } catch {
    return { entries: [] };
  }
}
export function saveRanking(store) {
  localStorage.setItem(KEY, JSON.stringify(store));
}
export function addEntry(store, entry) {
  store.entries.push(entry);
  store.entries.sort((a, b) => b.score - a.score || b.atMs - a.atMs);
  if (store.entries.length > MAX_ENTRIES)
    store.entries.length = MAX_ENTRIES;
  saveRanking(store);
}
function isEntry(v) {
  return v && typeof v.name === "string" && typeof v.score === "number" && typeof v.atMs === "number" && typeof v.mode === "string";
}

