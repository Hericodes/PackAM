/**
 * Recent searches, kept on this device only (localStorage): a convenience, never sent anywhere. Pure, so the rules
 * are unit-tested; LiveSearch does the reading and writing.
 */
export const RECENT_SEARCHES_KEY = "packam:recent-searches";
export const MAX_RECENT_SEARCHES = 6;

/** Whatever is stored, back as a clean list (bad or old data reads as empty). */
export function parseRecentSearches(raw: string | null): string[] {
  if (!raw) return [];
  try {
    const value: unknown = JSON.parse(raw);
    if (!Array.isArray(value)) return [];
    return value.filter((entry): entry is string => typeof entry === "string" && entry.trim().length >= 2).map((entry) => entry.trim().slice(0, 60)).slice(0, MAX_RECENT_SEARCHES);
  } catch {
    return [];
  }
}

/** The newest search first; the same words (any case) only once. */
export function addRecentSearch(list: string[], query: string): string[] {
  const clean = query.trim().replace(/\s+/g, " ").slice(0, 60);
  if (clean.length < 2) return list;
  return [clean, ...list.filter((entry) => entry.toLocaleLowerCase() !== clean.toLocaleLowerCase())].slice(0, MAX_RECENT_SEARCHES);
}
