/**
 * The Elo each player closed a past season with, derived from `rating_history`.
 *
 * `player_ratings` holds the continuous rating and carries no season, so a
 * season's close is replayed: the initial rating plus every delta the player
 * absorbed in the rank up to and including that season. It mirrors
 * `projectRating` (plain sum, running-maximum peak, applied minus reversal plus
 * reinstatement games), so it lands on the value the rating row held then.
 *
 * A reversal or reinstatement is recorded with the season of the match it
 * corrects. Annulling an old match therefore corrects that season's close too,
 * which a stored snapshot would not.
 *
 * The result exposes the `player_ratings` columns (`user_id`, `rank_id`,
 * `rating`, `peak`, `games_played`), so it can stand in for that table in a
 * join. `scope` narrows the history read (by user, by rank); `season` is the
 * placeholder of the season to close, e.g. `$2` or `:closeSeason`.
 */
export function seasonCloseRatingsSql({
	season,
	scope,
}: {
	season: string;
	scope: string;
}): string {
	// 1000 is INITIAL_RATING (modules/rating/domain/RatingProjection).
	return `SELECT replay.user_id, replay.rank_id,
	       (1000 + SUM(replay.delta))::int AS rating,
	       GREATEST(1000, MAX(replay.rating_after))::int AS peak,
	       GREATEST(
	         COUNT(*) FILTER (WHERE replay.kind = 'applied')
	         - COUNT(*) FILTER (WHERE replay.kind = 'reversal')
	         + COUNT(*) FILTER (WHERE replay.kind = 'reinstatement'),
	         0
	       )::int AS games_played
	FROM (
	  SELECT history.user_id, history.rank_id, history.kind, history.delta,
	         1000 + SUM(history.delta) OVER (
	           PARTITION BY history.user_id, history.rank_id
	           ORDER BY history.created_at ASC, history.id ASC
	         ) AS rating_after
	  FROM rating_history history
	  WHERE history.season <= ${season} AND ${scope}
	) replay
	GROUP BY replay.user_id, replay.rank_id`;
}
