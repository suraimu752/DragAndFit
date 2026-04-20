export type RankingEntry = {
  name: string;
  score: number;
  atMs: number;
  mode: string;
};

export type RankingStore = {
  entries: RankingEntry[];
};

const KEY = "dragandfit_ranking_v1";
const MAX_ENTRIES = 100;

export function loadRanking(): RankingStore {
  const raw = localStorage.getItem(KEY);
  if (!raw) return { entries: [] };
  try {
    const parsed = JSON.parse(raw) as RankingStore;
    if (!parsed || !Array.isArray(parsed.entries)) return { entries: [] };
    return { entries: parsed.entries.filter(isEntry).slice(0, MAX_ENTRIES) };
  } catch {
    return { entries: [] };
  }
}

export function saveRanking(store: RankingStore) {
  localStorage.setItem(KEY, JSON.stringify(store));
}

export function addEntry(store: RankingStore, entry: RankingEntry) {
  store.entries.push(entry);
  store.entries.sort((a, b) => b.score - a.score || b.atMs - a.atMs);
  if (store.entries.length > MAX_ENTRIES) store.entries.length = MAX_ENTRIES;
  saveRanking(store);
}

function isEntry(v: any): v is RankingEntry {
  return (
    v &&
    typeof v.name === "string" &&
    typeof v.score === "number" &&
    typeof v.atMs === "number" &&
    typeof v.mode === "string"
  );
}

