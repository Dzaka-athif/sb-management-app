import type { Away, Person } from "./types";
import type { DateStr } from "../dates";

const HONORIFIC = /^(mas|pak|bapak|om|bu|ibu|ustadz|ust\.?|ustad|kak|bang|akh|akhi|br\.?|brother)\s+/i;

const key = (s: string) => s.trim().replace(/\s+/g, " ").toLowerCase();

/**
 * Find a person by what the owner typed: their `nama`, their `panggilan`, or
 * the name with a title in front ("Mas Fikri" finds "Fikri").
 */
export function findPerson(people: Person[], typed: string): Person | null {
  const k = key(typed);
  if (!k) return null;
  const bare = k.replace(HONORIFIC, "");
  return (
    people.find((p) => key(p.nama) === k) ??
    people.find((p) => p.panggilan && key(p.panggilan) === k) ??
    people.find((p) => key(p.nama) === bare) ??
    people.find((p) => p.panggilan && key(p.panggilan).replace(HONORIFIC, "") === bare) ??
    null
  );
}

/** How a message addresses someone: their panggilan, else their name as typed. */
export function displayName(people: Person[], typed: string): string {
  const p = findPerson(people, typed);
  return p ? p.panggilan || p.nama : typed.trim();
}

/** The roster key (`nama`) for what was typed, or the typed text itself. */
export function canonicalName(people: Person[], typed: string): string {
  return findPerson(people, typed)?.nama ?? typed.trim();
}

export function sameName(a: string, b: string): boolean {
  return key(a) === key(b);
}

/** Names (lower-cased) of people out of town on `date`. */
export function awayOn(away: Away[], people: Person[], date: DateStr): Set<string> {
  const out = new Set<string>();
  for (const a of away) if (a.dari <= date && date <= a.sampai) out.add(key(canonicalName(people, a.nama)));
  return out;
}

export function nameKey(s: string): string {
  return key(s);
}
