export const SEARCH_QUERY_LENGTH = { min: 2, max: 40 } as const;
export const SEARCH_LIMIT = 20;
/** Unregistered names are looked up in recent unranked matches only. */
export const UNREGISTERED_SEARCH_DAYS = 30;
export const LOOKALIKE_LIMIT = 10;

export function normalizeSearchQuery(query: string): string | null {
	const normalized = query.trim().replace(/\s+/g, " ");
	const length = Array.from(normalized).length;
	return length >= SEARCH_QUERY_LENGTH.min && length <= SEARCH_QUERY_LENGTH.max ? normalized : null;
}

/** An ILIKE pattern that finds the text anywhere; used with `ESCAPE '\'`. */
export function containsPattern(text: string): string {
	return `%${text.replace(/[\\%_]/g, (character) => `\\${character}`)}%`;
}
