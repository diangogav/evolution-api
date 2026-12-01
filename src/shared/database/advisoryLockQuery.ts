// Length-prefixed encoding for a (userId, rankId, season) ladder key. Must
// stay byte-identical in meaning to the game server's own advisory lock
// query (`EDOpro-server-ts/src/shared/stats/infrastructure/advisoryLockQuery.ts`):
// both sides call `pg_advisory_xact_lock(hashtextextended(...))` against the
// same three-part key, so a live match's ladder credit and this API's
// annul/un-annul/reversal writes for the same ladder genuinely serialize
// instead of taking two different locks. A plain "a|b|c" join is not
// injective when a value contains the delimiter — the length prefix on the
// middle field keeps the concatenation unambiguous.
/**
 * Third field of the key for a player's Elo in one ladder. Elo is continuous
 * across seasons, so its lock carries this fixed scope where a ladder's season
 * credit carries the season number. The game server locks its live rating
 * write with the same value (`RATING_LOCK_SCOPE` in its advisoryLockQuery); the
 * two must stay equal or a live match and an annulment stop serializing.
 */
export const RATING_LOCK_SCOPE = "elo";

export const LADDER_ADVISORY_LOCK_QUERY = `SELECT pg_advisory_xact_lock(hashtextextended($1 || ':' || length($2)::text || ':' || $2 || ':' || $3, 0))`;
