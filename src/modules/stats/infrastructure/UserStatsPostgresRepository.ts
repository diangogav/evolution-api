import { config } from "../../../config";
import { dataSource } from "../../../evolution-types/src/data-source";
import { PlayerStatsEntity } from "../../../evolution-types/src/entities/PlayerStatsEntity";
import { UserProfileEntity } from "../../../evolution-types/src/entities/UserProfileEntity";
import { BadgeArt, BadgeArtResolver, createBadgeArtResolver } from "../../achievements";
import { seasonCloseRatingsSql } from "../../../shared/database/seasonCloseRatings";
import { RankMemberPattern } from "../../../shared/ranks/RankMemberPatterns";
import { PeriodUserStats } from "../domain/PeriodUserStats";
import { RatingMembers } from "../domain/RatingMembers";
import { RankType, RatingSummary, UserStats } from "../domain/UserStats";
import { LeaderboardSortBy, UserStatsRepository } from "../domain/UserStatsRepository";

const PROVISIONAL_GAMES_THRESHOLD = 10;

const RATING_COLUMNS = `ranks.id AS "rankId", ranks.name AS "banListName", player_ratings.rating,
			        player_ratings.games_played AS "gamesPlayed", player_ratings.peak,
			        ranks.type AS "rankType"`;

// The player's continuous Elo: one row per ladder.
const FIND_CURRENT_RATINGS_QUERY = `SELECT ${RATING_COLUMNS}
			 FROM player_ratings
			 INNER JOIN ranks ON ranks.id = player_ratings.rank_id
			 WHERE player_ratings.user_id = $1
			 ORDER BY ranks.name ASC`;

// The Elo the player closed a past season with, replayed from the history.
const FIND_SEASON_CLOSE_RATINGS_QUERY = `SELECT ${RATING_COLUMNS}
			 FROM (${seasonCloseRatingsSql({ season: "$2", scope: "history.user_id = $1" })}) player_ratings
			 INNER JOIN ranks ON ranks.id = player_ratings.rank_id
			 ORDER BY ranks.name ASC`;

// A player with no stats row in the season: zeros in the shape the played
// profile has on the wire (position is a bigint there, so a string here), with
// every achievement the player holds.
const FIND_UNPLAYED_PROFILE_QUERY = `SELECT users.id AS user_id, users.username,
			        0 AS points, 0 AS wins, 0 AS losses, NULL::float8 AS win_rate, '0' AS position,
			        COALESCE(
			          jsonb_agg(
			            jsonb_build_object(
			              'id', a.id,
			              'name', a.name,
			              'description', a.description,
			              'icon', a.icon,
			              'earnedPoints', a.earned_points,
			              'code', a.code,
			              'art', a.art,
			              'season', ua.season,
			              'unlockedAt', ua.unlocked_at,
			              'labels', ua.labels
			            )
			          ) FILTER (WHERE a.id IS NOT NULL), '[]'::jsonb
			        ) AS achievements
			 FROM users
			 LEFT JOIN user_achievements ua ON ua.user_id = users.id
			 LEFT JOIN achievements a ON a.id = ua.achievement_id
			 WHERE users.id = $1 AND users.deleted_at IS NULL
			 GROUP BY users.id, users.username`;

export class UserStatsPostgresRepository implements UserStatsRepository {
	/** The season being played; any season before it is closed. */
	constructor(
		private readonly currentSeason: () => number = () => config.season,
		private readonly badgeArt: BadgeArtResolver = createBadgeArtResolver(
			config.cosmeticsPublicBaseUrl,
		),
	) {}

	/** Rows carry the art folder of each achievement; the profile gets its URLs. */
	private withBadgeArt<T extends { art?: unknown }>(
		achievements: T[] | undefined,
	): Array<Omit<T, "art"> & { art: BadgeArt | null }> {
		return (achievements ?? []).map((achievement) => ({
			...achievement,
			art: this.badgeArt(typeof achievement.art === "string" ? achievement.art : null),
		}));
	}

	async find(
		userId: string,
		banListName: string,
		season: number,
		label?: string,
	): Promise<UserStats | null> {
		const subQuery = dataSource
			.createQueryBuilder()
			.select([
				"users.username AS username",
				"player_stats.user_id AS user_id",
				"player_stats.points AS points",
				"player_stats.wins AS wins",
				"player_stats.losses AS losses",
				"ranks.name AS banListName",
				"(player_stats.wins::float / NULLIF(player_stats.wins + player_stats.losses, 0)) * 100 AS win_rate",
				"RANK() OVER (ORDER BY player_stats.points DESC, (player_stats.wins::float / NULLIF(player_stats.wins + player_stats.losses, 0)) DESC) AS position",
			])
			.from(PlayerStatsEntity, "player_stats")
			.innerJoin("ranks", "ranks", "ranks.id = player_stats.rank_id")
			.innerJoin("users", "users", "users.id = player_stats.user_id")
			.where("ranks.name = :banListName", { banListName })
			.andWhere("player_stats.season = :season", { season });

		const response = await dataSource
			.createQueryBuilder()
			.select([
				"rp.*",
				`COALESCE(
								jsonb_agg(
										CASE
												WHEN a.id IS NOT NULL AND (:label::jsonb IS NULL OR ua.labels::jsonb @> :label::jsonb) THEN jsonb_build_object(
														'id', a.id,
														'name', a.name,
														'description', a.description,
														'icon', a.icon,
														'earnedPoints', a.earned_points,
														'code', a.code,
														'art', a.art,
														'season', ua.season,
														'unlockedAt', ua.unlocked_at,
														'labels', ua.labels
												)
										END
								) FILTER (WHERE a.id IS NOT NULL AND (:label::jsonb IS NULL OR ua.labels::jsonb @> :label::jsonb)), '[]'::jsonb
						) AS achievements`,
			])
			.from(`(${subQuery.getQuery()})`, "rp")
			.leftJoin("user_achievements", "ua", "ua.user_id = rp.user_id")
			.leftJoin("achievements", "a", "a.id = ua.achievement_id")
			.where("rp.user_id = :userId", { userId })
			.groupBy(
				"rp.username, rp.user_id, rp.points, rp.wins, rp.losses, rp.banListName, rp.win_rate, rp.position",
			)
			.setParameters({
				...subQuery.getParameters(),
				label: label ? JSON.stringify([label]) : null,
			})
			.getRawOne();

		if (!response) {
			return null;
		}

		const ratings = await this.findRatings(userId, season);

		return UserStats.from({
			...response,
			achievements: this.withBadgeArt(response.achievements),
			userId: response.user_id,
			winRate: response.win_rate,
			ratings,
		});
	}

	async findUnplayed(userId: string, season: number): Promise<UserStats | null> {
		const [profile] = await dataSource.query(FIND_UNPLAYED_PROFILE_QUERY, [userId]);

		if (!profile) {
			return null;
		}

		const ratings = await this.findRatings(userId, season);

		return UserStats.from({
			...profile,
			achievements: this.withBadgeArt(profile.achievements),
			userId: profile.user_id,
			winRate: profile.win_rate,
			ratings,
		});
	}

	/**
	 * The player's Elo in every ladder they have a rating in. Elo is continuous
	 * across seasons: the season being played (or a later one) answers with the
	 * live rating, and a closed season with the rating it ended on.
	 */
	private async findRatings(userId: string, season: number): Promise<RatingSummary[]> {
		const rows: {
			rankId: string;
			banListName: string;
			rating: number;
			gamesPlayed: number;
			peak: number;
			rankType: RankType;
		}[] =
			season < this.currentSeason()
				? await dataSource.query(FIND_SEASON_CLOSE_RATINGS_QUERY, [userId, season])
				: await dataSource.query(FIND_CURRENT_RATINGS_QUERY, [userId]);

		const ratings = rows.map((row) => ({
			rankId: row.rankId,
			rating: {
				banListName: row.banListName,
				rating: row.rating,
				gamesPlayed: row.gamesPlayed,
				peak: row.peak,
				provisional: row.gamesPlayed < PROVISIONAL_GAMES_THRESHOLD,
				rankType: row.rankType,
			},
		}));

		const groupRankIds = ratings
			.filter(({ rating }) => rating.rankType === "group")
			.map(({ rankId }) => rankId);

		if (groupRankIds.length === 0) {
			return ratings.map(({ rating }) => rating);
		}

		return RatingMembers.attach(ratings, await this.groupPatterns(groupRankIds));
	}

	private async groupPatterns(rankIds: string[]): Promise<RankMemberPattern[]> {
		return dataSource.query(
			`SELECT rank_members.rank_id AS "rankId", rank_members.pattern
			 FROM rank_members
			 WHERE rank_members.rank_id = ANY($1)`,
			[rankIds],
		);
	}

	async leaderboard({
		page,
		limit,
		banListName,
		season,
		sortBy = "points",
	}: {
		page: number;
		limit: number;
		banListName: string;
		season: number;
		sortBy?: LeaderboardSortBy;
	}): Promise<UserStats[]> {
		const winRateExpression =
			"(player_stats.wins::FLOAT / NULLIF(player_stats.losses + player_stats.wins, 0)) * 100";
		const ratingExpression = "MAX(player_ratings.rating)";
		const pointsOrdering = `player_stats.points DESC, (${winRateExpression}) DESC`;
		const positionOrdering =
			sortBy === "rating"
				? `${ratingExpression} DESC NULLS LAST, ${pointsOrdering}`
				: pointsOrdering;

		const query = dataSource
			.createQueryBuilder()
			.select([
				"users.id AS userId",
				"users.username AS username",
				"player_stats.points AS points",
				"player_stats.wins AS wins",
				"player_stats.losses AS losses",
				"ranks.name AS banListName",
				`${winRateExpression} AS winRate`,
				`${ratingExpression} AS rating`,
				"MAX(player_ratings.peak) AS peak",
				'MAX(player_ratings.games_played) AS "gamesPlayed"',
				`ROW_NUMBER() OVER (ORDER BY ${positionOrdering}) AS position`,
				`COALESCE(
                jsonb_agg(
                    CASE
                        WHEN a.id IS NOT NULL THEN jsonb_build_object(
                            'id', a.id,
                            'name', a.name,
                            'description', a.description,
                            'icon', a.icon,
                            'earnedPoints', a.earned_points,
                            'code', a.code,
                            'unlockedAt', ua.unlocked_at,
                            'labels', ua.labels
                        )
                    END
                ) FILTER (WHERE a.id IS NOT NULL), '[]'::jsonb
            ) AS achievements`,
			])
			.from(PlayerStatsEntity, "player_stats")
			.innerJoin("ranks", "ranks", "ranks.id = player_stats.rank_id")
			.innerJoin(UserProfileEntity, "users", "player_stats.userId = users.id")
			.leftJoin(
				// A closed season ranks by the Elo it ended on; the one being played
				// by the live rating. Both expose the same columns.
				season < this.currentSeason()
					? `(${seasonCloseRatingsSql({
							season: ":season",
							scope: "history.rank_id IN (SELECT id FROM ranks WHERE name = :banListName)",
						})})`
					: "player_ratings",
				"player_ratings",
				"player_ratings.user_id = player_stats.user_id AND player_ratings.rank_id = player_stats.rank_id",
			)
			.leftJoin("user_achievements", "ua", "ua.user_id = users.id")
			.leftJoin("achievements", "a", "a.id = ua.achievement_id")
			.where("ranks.name = :banListName", { banListName })
			.andWhere("player_stats.season = :season", { season })
			.groupBy(
				"users.id, users.username, player_stats.points, player_stats.wins, player_stats.losses, ranks.name",
			);

		if (sortBy === "rating") {
			query
				.orderBy(ratingExpression, "DESC", "NULLS LAST")
				.addOrderBy("player_stats.points", "DESC");
		} else {
			query.orderBy("player_stats.points", "DESC");
		}

		const leaderboard = await query
			.addOrderBy("winRate", "DESC")
			.offset((page - 1) * limit)
			.limit(limit)
			.setParameters({ banListName })
			.getRawMany();

		return leaderboard.map((item) =>
			UserStats.from({
				...item,
				userId: item.userid,
				winRate: item.winrate,
				rating: item.rating ?? null,
				peak: item.peak ?? null,
				provisional:
					item.gamesPlayed === null || item.gamesPlayed === undefined
						? null
						: item.gamesPlayed < PROVISIONAL_GAMES_THRESHOLD,
			}),
		);
	}

	async getBestPlayerOfLastCompletedWeek(): Promise<PeriodUserStats[]> {
		const response = await dataSource.query(`
			WITH current_utc AS (
				SELECT NOW() AT TIME ZONE 'UTC' AS now_utc
			),
			current_week AS (
				SELECT DATE_TRUNC('week', now_utc)::date AS week_start
				FROM current_utc
			),
			target_week AS (
				SELECT
					cw.week_start - INTERVAL '7 days' AS week_start,
					cw.week_start - INTERVAL '1 day'  AS week_end,
					cw.week_start                     AS week_end_exclusive
				FROM current_week cw
			),
			week_matches AS (
				SELECT
					m.user_id,
					tw.week_start,
					tw.week_end,
					SUM(m.points) AS total_points,
					COUNT(*) FILTER (WHERE m.winner = true) AS wins,
					COUNT(*) FILTER (WHERE m.winner = false) AS losses
				FROM matches m
				CROSS JOIN target_week tw
				JOIN users u ON u.id = m.user_id AND u.deleted_at IS NULL
				WHERE m.date >= tw.week_start
					AND m.date < tw.week_end_exclusive
					AND m.anulled = false
					AND m.deleted_at IS NULL
				GROUP BY m.user_id, tw.week_start, tw.week_end
			),
			ranked AS (
				SELECT *,
					DENSE_RANK() OVER (ORDER BY total_points DESC) AS rank
				FROM week_matches
			)
			SELECT
				r.user_id,
				u.username,
				r.week_start,
				r.week_end,
				r.total_points,
				r.wins,
				r.losses
			FROM ranked r
			JOIN users u ON u.id = r.user_id
			WHERE r.rank = 1;
		`);

		return response.map((item) =>
			PeriodUserStats.from({
				userId: item?.user_id,
				username: item?.username,
				points: item?.total_points,
				wins: item?.wins,
				losses: item?.losses,
				from: item?.week_start,
				to: item?.week_end,
			}),
		);
	}
}
