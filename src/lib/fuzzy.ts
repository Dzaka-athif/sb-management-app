/**
 * Fuzzy renter-name matching for admin chat commands (spec §5.2).
 * Pure functions; no I/O.
 */

export interface NameCandidate<T> {
  item: T;
  score: number; // higher is better, 0–100
}

export function normalizeName(s: string): string {
  return s
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function levenshtein(a: string, b: string): number {
  if (a === b) return 0;
  if (!a.length) return b.length;
  if (!b.length) return a.length;
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    for (let j = 1; j <= b.length; j++) {
      cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    }
    prev = cur;
  }
  return prev[b.length];
}

/** Score how well `query` matches `name` (0 = no match). */
export function scoreName(query: string, name: string): number {
  const q = normalizeName(query);
  const n = normalizeName(name);
  if (!q || !n) return 0;
  if (q === n) return 100;
  if (n.startsWith(q)) return 90;
  const words = n.split(" ");
  const qWords = q.split(" ");
  // Every query word is a word (or word prefix) of the name: "ahmad", "fauzi", "ah fau"
  if (qWords.every((qw) => words.some((w) => w === qw))) return 85;
  if (qWords.every((qw) => words.some((w) => w.startsWith(qw)))) return 75;
  if (n.includes(q)) return 65;
  // Typos: compare against each word and the full name
  let best = 0;
  for (const target of [n, ...words]) {
    const d = levenshtein(q, target);
    const len = Math.max(q.length, target.length);
    const allowed = len <= 4 ? 1 : len <= 8 ? 2 : 3;
    if (d <= allowed) best = Math.max(best, Math.round(60 - (d / len) * 30));
  }
  return best;
}

/**
 * Rank items by name match. If there's a clear winner (exact match, or a
 * score well above the next), only that one is returned.
 */
export function matchNames<T>(query: string, items: T[], getName: (t: T) => string): NameCandidate<T>[] {
  const ranked = items
    .map((item) => ({ item, score: scoreName(query, getName(item)) }))
    .filter((c) => c.score > 0)
    .sort((a, b) => b.score - a.score);
  if (ranked.length <= 1) return ranked;
  const [first, second] = ranked;
  if (first.score === 100 && second.score < 100) return [first];
  if (first.score - second.score >= 20) return [first];
  // Keep everything within reach of the best match
  return ranked.filter((c) => c.score >= first.score - 20);
}

/**
 * Renter matching for the `cash` command: moved-out renters are ignored
 * unless they are the only match.
 */
export function matchRenters<T extends { nama: string; status: string }>(query: string, renters: T[]): T[] {
  const all = matchNames(query, renters, (r) => r.nama);
  const active = all.filter((c) => c.item.status !== "keluar");
  return (active.length ? active : all).map((c) => c.item);
}
