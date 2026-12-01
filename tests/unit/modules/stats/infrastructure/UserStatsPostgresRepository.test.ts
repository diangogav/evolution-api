import { afterEach, beforeEach, describe, expect, it, mock, spyOn } from "bun:test";

import { dataSource } from "../../../../../src/evolution-types/src/data-source";
import { PeriodUserStats } from "../../../../../src/modules/stats/domain/PeriodUserStats";
import { RatingSummary } from "../../../../../src/modules/stats/domain/UserStats";
import { UserStatsPostgresRepository } from "../../../../../src/modules/stats/infrastructure/UserStatsPostgresRepository";

function stubMainQuery(rawOne: Record<string, unknown> | null) {
	const chain: Record<string, unknown> = {};
	const chainable = [
		"select",
		"from",
		"innerJoin",
		"leftJoin",
		"where",
		"andWhere",
		"groupBy",
		"setParameters",
	];
	for (const method of chainable) {
		chain[method] = mock(() => chain);
	}
	chain.getQuery = mock(() => "SELECT 1");
	chain.getParameters = mock(() => ({}));
	chain.getRawOne = mock(async () => rawOne);

	return spyOn(dataSource, "createQueryBuilder").mockImplementation(() => chain as never);
}

describe("UserStatsPostgresRepository — ratings", () => {
	const rawStatsRow = {
		username: "duelist",
		user_id: "user-1",
		points: 120,
		wins: 10,
		losses: 4,
		banlistname: "Global",
		win_rate: "71.4",
		position: 3,
		achievements: [],
	};

	it("turns the art folder of each achievement into its badge URLs", async () => {
		stubMainQuery({
			...rawStatsRow,
			achievements: [
				{
					id: 1001,
					code: "first_win",
					art: "achievements/first_win-v2/",
					unlockedAt: "2026-09-01",
					season: 7,
				},
				{ id: 7, code: null, art: null, unlockedAt: "2026-09-02" },
			],
		});
		const querySpy = spyOn(dataSource, "query").mockResolvedValue([]);

		const result = await new UserStatsPostgresRepository(
			() => 8,
			(ref) => (ref ? { src: `${ref}128.webp`, src2x: `${ref}256.webp` } : null),
		).find("user-1", "Global", 5);

		expect(result?.toJson().achievements.map((achievement) => achievement.art)).toEqual([
			{ src: "achievements/first_win-v2/128.webp", src2x: "achievements/first_win-v2/256.webp" },
			null,
		]);
		expect(result?.toJson().achievements.map((achievement) => achievement.season)).toEqual([
			7,
			null,
		]);
		querySpy.mockRestore();
	});

	it("reads the player's continuous ratings, whatever the season asked for, and derives provisional from games_played", async () => {
		const queryBuilderSpy = stubMainQuery(rawStatsRow);
		const querySpy = spyOn(dataSource, "query").mockResolvedValue([
			{ banListName: "Global", rating: 1050, gamesPlayed: 12, peak: 1080, rankType: "global" },
			{ banListName: "Edison", rating: 980, gamesPlayed: 3, peak: 1020, rankType: "banlist" },
		]);

		const result = await new UserStatsPostgresRepository().find("user-1", "Global", 5);

		expect(querySpy).toHaveBeenCalledTimes(1);
		const [sql, params] = querySpy.mock.calls[0] as [string, unknown[]];
		expect(sql).toContain("player_ratings");
		expect(sql).toContain("INNER JOIN ranks ON ranks.id = player_ratings.rank_id");
		expect(sql).not.toContain("season");
		expect(params).toEqual(["user-1"]);

		expect(result?.toJson().ratings).toEqual([
			{
				banListName: "Global",
				rating: 1050,
				gamesPlayed: 12,
				peak: 1080,
				provisional: false,
				rankType: "global",
			},
			{
				banListName: "Edison",
				rating: 980,
				gamesPlayed: 3,
				peak: 1020,
				provisional: true,
				rankType: "banlist",
			},
		]);

		queryBuilderSpy.mockRestore();
		querySpy.mockRestore();
	});

	it("answers a closed season with the ratings it ended on, replayed from rating_history", async () => {
		stubMainQuery(rawStatsRow);
		const querySpy = spyOn(dataSource, "query").mockResolvedValue([
			{ banListName: "Edison", rating: 1040, gamesPlayed: 22, peak: 1090, rankType: "banlist" },
		]);

		querySpy.mockClear();

		// Season 7 is being played, so season 5 is closed.
		const result = await new UserStatsPostgresRepository(() => 7).find("user-1", "Global", 5);

		const [sql, params] = querySpy.mock.calls[0] as [string, unknown[]];
		expect(sql).toContain("FROM rating_history history");
		expect(sql).toContain("history.season <= $2 AND history.user_id = $1");
		expect(sql).not.toContain("FROM player_ratings\n");
		expect(params).toEqual(["user-1", 5]);
		expect(result?.toJson().ratings).toEqual([
			{
				banListName: "Edison",
				rating: 1040,
				gamesPlayed: 22,
				peak: 1090,
				provisional: false,
				rankType: "banlist",
			},
		]);
	});

	it("answers the season being played, or a later one, with the live ratings", async () => {
		stubMainQuery(rawStatsRow);
		const querySpy = spyOn(dataSource, "query").mockResolvedValue([]);
		querySpy.mockClear();

		await new UserStatsPostgresRepository(() => 7).find("user-1", "Global", 7);
		await new UserStatsPostgresRepository(() => 7).find("user-1", "Global", 8);

		expect(querySpy).toHaveBeenCalledTimes(2);
		for (const [sql, params] of querySpy.mock.calls as [string, unknown[]][]) {
			expect(sql).not.toContain("rating_history");
			expect(params).toEqual(["user-1"]);
		}
	});

	it("builds the profile of a player who has not played the season from their account, achievements and ratings", async () => {
		const querySpy = spyOn(dataSource, "query");
		querySpy.mockClear();
		querySpy
			.mockResolvedValueOnce([
				{
					user_id: "user-1",
					username: "duelist",
					points: 0,
					wins: 0,
					losses: 0,
					win_rate: null,
					position: "0",
					achievements: [],
				},
			])
			.mockResolvedValueOnce([
				{ banListName: "Edison", rating: 1040, gamesPlayed: 22, peak: 1090, rankType: "banlist" },
			]);

		const result = await new UserStatsPostgresRepository(() => 8).findUnplayed("user-1", 8);

		const [profileSql, profileParams] = querySpy.mock.calls[0] as [string, unknown[]];
		expect(profileSql).toContain("FROM users");
		expect(profileSql).toContain("users.deleted_at IS NULL");
		expect(profileParams).toEqual(["user-1"]);
		expect(result?.toJson()).toMatchObject({
			userId: "user-1",
			username: "duelist",
			points: 0,
			wins: 0,
			losses: 0,
			winRate: null,
			position: "0",
			achievements: [],
			ratings: [{ banListName: "Edison", rating: 1040, gamesPlayed: 22, peak: 1090 }],
		});
	});

	it("has no unplayed profile for a user that does not exist, and reads no ratings", async () => {
		const querySpy = spyOn(dataSource, "query");
		querySpy.mockClear();
		querySpy.mockResolvedValueOnce([]);

		expect(await new UserStatsPostgresRepository(() => 8).findUnplayed("ghost", 8)).toBeNull();
		expect(querySpy).toHaveBeenCalledTimes(1);
	});

	it("returns an empty ratings array when the user has no player_ratings rows this season", async () => {
		const queryBuilderSpy = stubMainQuery(rawStatsRow);
		const querySpy = spyOn(dataSource, "query").mockResolvedValue([]);

		const result = await new UserStatsPostgresRepository().find("user-1", "Global", 5);

		expect(result?.toJson().ratings).toEqual([]);

		queryBuilderSpy.mockRestore();
		querySpy.mockRestore();
	});

	it("does not query player_ratings when the base stats row does not exist", async () => {
		const queryBuilderSpy = stubMainQuery(null);
		const querySpy = spyOn(dataSource, "query").mockResolvedValue([]);

		const result = await new UserStatsPostgresRepository().find("user-1", "Global", 5);

		expect(result).toBeNull();
		expect(querySpy).not.toHaveBeenCalled();

		queryBuilderSpy.mockRestore();
		querySpy.mockRestore();
	});
});

describe("UserStatsPostgresRepository — rating members", () => {
	const rawStatsRow = {
		username: "duelist",
		user_id: "user-1",
		points: 120,
		wins: 10,
		losses: 4,
		banlistname: "Global",
		win_rate: "71.4",
		position: 3,
		achievements: [],
	};

	function ratingRow(rankId: string, banListName: string, rankType: string) {
		return { rankId, banListName, rating: 1000, gamesPlayed: 20, peak: 1010, rankType };
	}

	function stubRatingQueries(ratingRows: unknown[], patternRows: unknown[] = []) {
		return spyOn(dataSource, "query").mockImplementation((async (sql: string) =>
			sql.includes("rank_members") ? patternRows : ratingRows) as never);
	}

	async function ratingsOf(ratingRows: unknown[], patternRows: unknown[] = []) {
		const queryBuilderSpy = stubMainQuery(rawStatsRow);
		const querySpy = stubRatingQueries(ratingRows, patternRows);

		const result = await new UserStatsPostgresRepository().find("user-1", "Global", 5);
		const calls = [...querySpy.mock.calls] as [string, unknown[]][];

		queryBuilderSpy.mockRestore();
		querySpy.mockRestore();

		return { ratings: result?.toJson().ratings ?? [], calls };
	}

	function membersOf(ratings: RatingSummary[], banListName: string) {
		return ratings.find((rating) => rating.banListName === banListName)?.members;
	}

	it("nests the ban list ladders matched by a group's patterns under that group", async () => {
		const { ratings } = await ratingsOf(
			[
				ratingRow("rank-edison", "2010.03 Edison", "banlist"),
				ratingRow("rank-edison-group", "Edison", "group"),
				ratingRow("rank-goat", "Goat", "banlist"),
			],
			[{ rankId: "rank-edison-group", pattern: "* Edison" }],
		);

		expect(membersOf(ratings, "Edison")).toEqual(["2010.03 Edison"]);
	});

	it("reads every group's patterns with a single query", async () => {
		const { calls } = await ratingsOf(
			[
				ratingRow("rank-edison-group", "Edison", "group"),
				ratingRow("rank-retro-group", "Retro", "group"),
				ratingRow("rank-march", "March 2010 Edison", "banlist"),
			],
			[
				{ rankId: "rank-edison-group", pattern: "* Edison" },
				{ rankId: "rank-retro-group", pattern: "March 2010 Edison" },
			],
		);

		expect(calls).toHaveLength(2);
		const [sql, params] = calls[1];
		expect(sql).toContain("rank_members");
		expect(params).toEqual([["rank-edison-group", "rank-retro-group"]]);
	});

	it("lists a ban list matched by two groups inside both groups", async () => {
		const { ratings } = await ratingsOf(
			[
				ratingRow("rank-edison-group", "Edison", "group"),
				ratingRow("rank-march", "March 2010 Edison", "banlist"),
				ratingRow("rank-retro-group", "Retro", "group"),
			],
			[
				{ rankId: "rank-edison-group", pattern: "* Edison" },
				{ rankId: "rank-retro-group", pattern: "March 2010 Edison" },
			],
		);

		expect(membersOf(ratings, "Edison")).toEqual(["March 2010 Edison"]);
		expect(membersOf(ratings, "Retro")).toEqual(["March 2010 Edison"]);
	});

	it("keeps a ban list that matches no pattern out of every group's members", async () => {
		const { ratings } = await ratingsOf(
			[
				ratingRow("rank-edison-group", "Edison", "group"),
				ratingRow("rank-goat", "Goat", "banlist"),
				ratingRow("rank-tcg-group", "TCG", "group"),
			],
			[
				{ rankId: "rank-edison-group", pattern: "* Edison" },
				{ rankId: "rank-tcg-group", pattern: "* TCG" },
			],
		);

		expect(membersOf(ratings, "Edison")).toEqual([]);
		expect(membersOf(ratings, "TCG")).toEqual([]);
	});

	it("orders the members of a group like the ratings list itself", async () => {
		const { ratings } = await ratingsOf(
			[
				ratingRow("rank-march", "2010.03 Edison", "banlist"),
				ratingRow("rank-september", "2010.09 Edison", "banlist"),
				ratingRow("rank-edison-group", "Edison", "group"),
			],
			[{ rankId: "rank-edison-group", pattern: "* Edison" }],
		);

		expect(membersOf(ratings, "Edison")).toEqual(["2010.03 Edison", "2010.09 Edison"]);
	});

	it("does not add a members key to ban list and global entries", async () => {
		const { ratings } = await ratingsOf(
			[
				ratingRow("rank-march", "2010.03 Edison", "banlist"),
				ratingRow("rank-edison-group", "Edison", "group"),
				ratingRow("rank-global", "Global", "global"),
			],
			[{ rankId: "rank-edison-group", pattern: "* Edison" }],
		);

		expect(ratings.find((rating) => rating.banListName === "2010.03 Edison")).not.toHaveProperty(
			"members",
		);
		expect(ratings.find((rating) => rating.banListName === "Global")).not.toHaveProperty("members");
	});

	it("does not read the group patterns when the user has no group rating", async () => {
		const { calls } = await ratingsOf([ratingRow("rank-global", "Global", "global")]);

		expect(calls).toHaveLength(1);
	});
});

type MockedCalls = { mock: { calls: unknown[][] } };

function stubLeaderboardQuery(rows: Record<string, unknown>[]) {
	const chain: Record<string, unknown> = {};
	const chainable = [
		"select",
		"from",
		"innerJoin",
		"leftJoin",
		"where",
		"andWhere",
		"groupBy",
		"orderBy",
		"addOrderBy",
		"offset",
		"limit",
		"setParameters",
	];
	for (const method of chainable) {
		chain[method] = mock(() => chain);
	}
	chain.getRawMany = mock(async () => rows);

	const queryBuilderSpy = spyOn(dataSource, "createQueryBuilder").mockImplementation(
		() => chain as never,
	);

	return { chain, queryBuilderSpy };
}

function positionExpression(chain: Record<string, unknown>): string {
	const columns = (chain.select as MockedCalls).mock.calls[0][0] as string[];
	const expression = columns.find((column) => column.includes("ROW_NUMBER"));

	return expression ?? "";
}

describe("UserStatsPostgresRepository — leaderboard", () => {
	const params = { page: 1, limit: 10, banListName: "Global", season: 5 };

	it("orders by rating DESC NULLS LAST before points when sorting by rating", async () => {
		const { chain, queryBuilderSpy } = stubLeaderboardQuery([]);

		await new UserStatsPostgresRepository().leaderboard({ ...params, sortBy: "rating" });

		expect(positionExpression(chain)).toContain(
			"ORDER BY MAX(player_ratings.rating) DESC NULLS LAST, player_stats.points DESC",
		);
		expect(chain.orderBy).toHaveBeenCalledWith("MAX(player_ratings.rating)", "DESC", "NULLS LAST");
		expect(chain.addOrderBy).toHaveBeenCalledWith("player_stats.points", "DESC");
		expect(chain.addOrderBy).toHaveBeenCalledWith("winRate", "DESC");

		queryBuilderSpy.mockRestore();
	});

	it("joins the live ratings for the season being played and the season close for a closed one", async () => {
		const live = stubLeaderboardQuery([]);
		await new UserStatsPostgresRepository(() => 5).leaderboard(params);
		const liveJoin = (live.chain.leftJoin as MockedCalls).mock.calls[0];
		expect(liveJoin[0]).toBe("player_ratings");
		expect(liveJoin[2]).not.toContain("season");
		live.queryBuilderSpy.mockRestore();

		const closed = stubLeaderboardQuery([]);
		await new UserStatsPostgresRepository(() => 7).leaderboard(params);
		const [source, alias] = (closed.chain.leftJoin as MockedCalls).mock.calls[0] as string[];
		expect(source.startsWith("(")).toBe(true);
		expect(source).toContain("FROM rating_history history");
		expect(source).toContain("history.season <= :season");
		expect(source).toContain("WHERE name = :banListName");
		expect(alias).toBe("player_ratings");
		closed.queryBuilderSpy.mockRestore();
	});

	it("keeps the points ordering when sorting by points", async () => {
		const { chain, queryBuilderSpy } = stubLeaderboardQuery([]);

		await new UserStatsPostgresRepository().leaderboard({ ...params, sortBy: "points" });

		expect(positionExpression(chain)).toBe(
			"ROW_NUMBER() OVER (ORDER BY player_stats.points DESC, ((player_stats.wins::FLOAT / NULLIF(player_stats.losses + player_stats.wins, 0)) * 100) DESC) AS position",
		);
		expect(chain.orderBy).toHaveBeenCalledWith("player_stats.points", "DESC");
		expect(chain.addOrderBy).toHaveBeenCalledWith("winRate", "DESC");
		expect((chain.orderBy as MockedCalls).mock.calls).toHaveLength(1);
		expect((chain.addOrderBy as MockedCalls).mock.calls).toHaveLength(1);

		queryBuilderSpy.mockRestore();
	});

	it("defaults to the points ordering when no sortBy is given", async () => {
		const { chain, queryBuilderSpy } = stubLeaderboardQuery([]);

		await new UserStatsPostgresRepository().leaderboard(params);

		expect(positionExpression(chain)).not.toContain("player_ratings");
		expect(chain.orderBy).toHaveBeenCalledWith("player_stats.points", "DESC");
		expect((chain.addOrderBy as MockedCalls).mock.calls).toEqual([["winRate", "DESC"]]);

		queryBuilderSpy.mockRestore();
	});

	it("exposes rating, peak and provisional as null for players without a rating row", async () => {
		const { queryBuilderSpy } = stubLeaderboardQuery([
			{
				userid: "user-1",
				username: "rated",
				points: 120,
				wins: 10,
				losses: 4,
				banlistname: "Global",
				winrate: "71.4",
				position: 1,
				rating: 1050,
				peak: 1080,
				gamesPlayed: 4,
				achievements: [],
			},
			{
				userid: "user-2",
				username: "unrated",
				points: 90,
				wins: 6,
				losses: 6,
				banlistname: "Global",
				winrate: "50",
				position: 2,
				rating: null,
				peak: null,
				gamesPlayed: null,
				achievements: [],
			},
		]);

		const result = await new UserStatsPostgresRepository().leaderboard(params);

		expect(result.map((stats) => stats.toJson().rating)).toEqual([1050, null]);
		expect(result.map((stats) => stats.toJson().peak)).toEqual([1080, null]);
		expect(result.map((stats) => stats.toJson().provisional)).toEqual([true, null]);

		queryBuilderSpy.mockRestore();
	});
});

function bestPlayerRow(overrides: Record<string, unknown> = {}) {
	return {
		user_id: "user-fuku",
		username: "Fuku",
		week_start: "2026-08-31",
		week_end: "2026-09-06",
		total_points: 33,
		wins: 11,
		losses: 4,
		...overrides,
	};
}

function normalizeSql(sql: string): string {
	return sql.replace(/\s+/g, " ").trim();
}

function cteBody(sql: string, name: string): string {
	const normalized = normalizeSql(sql);
	const start = normalized.indexOf(`${name} AS (`);
	expect(start).toBeGreaterThanOrEqual(0);
	const rest = normalized.slice(start);
	const end = rest.search(/\)\s*,\s*\w+ AS \(|\)\s*SELECT/);
	expect(end).toBeGreaterThan(0);
	return rest.slice(0, end);
}

describe("UserStatsPostgresRepository — getBestPlayerOfLastCompletedWeek", () => {
	let querySpy: ReturnType<typeof spyOn>;
	let repository: UserStatsPostgresRepository;

	beforeEach(() => {
		querySpy = spyOn(dataSource, "query").mockResolvedValue([]);
		repository = new UserStatsPostgresRepository();
	});

	afterEach(() => {
		mock.restore();
	});

	async function executedSql(): Promise<string> {
		await repository.getBestPlayerOfLastCompletedWeek();
		expect(querySpy).toHaveBeenCalledTimes(1);
		const [sql] = querySpy.mock.calls[0] as [string];
		return sql;
	}

	it("ignores annulled matches when aggregating a player's week", async () => {
		const aggregation = cteBody(await executedSql(), "week_matches");

		expect(aggregation).toContain("m.anulled = false");
	});

	it("ignores soft-deleted matches when aggregating a player's week", async () => {
		const aggregation = cteBody(await executedSql(), "week_matches");

		expect(aggregation).toContain("m.deleted_at IS NULL");
	});

	it("restricts the aggregation to the target week before grouping instead of scanning every match", async () => {
		const aggregation = cteBody(await executedSql(), "week_matches");

		expect(aggregation).toMatch(/m\.date >= \w+\.week_start/);
		expect(aggregation).toMatch(/m\.date < \w+\.week_end_exclusive/);
		expect(aggregation).toContain("GROUP BY");
		expect(aggregation.indexOf("WHERE")).toBeLessThan(aggregation.indexOf("GROUP BY"));
	});

	it("derives the target week from the Monday-based week start and names it as such", async () => {
		const sql = normalizeSql(await executedSql());

		expect(sql).toContain("DATE_TRUNC('week'");
		expect(sql).toContain("week_start");
		expect(sql).toContain("week_end_exclusive");
		expect(sql).not.toMatch(/sunday/i);
	});

	it("keeps excluding deleted users and keeps DENSE_RANK ties for the top spot", async () => {
		const sql = normalizeSql(await executedSql());

		expect(sql).toContain("u.deleted_at IS NULL");
		expect(sql).toContain("DENSE_RANK() OVER (ORDER BY total_points DESC)");
		expect(sql).toContain("rank = 1");
	});

	it("maps every returned row into PeriodUserStats with the week bounds as from/to", async () => {
		querySpy.mockResolvedValueOnce([
			bestPlayerRow(),
			bestPlayerRow({ user_id: "user-tied", username: "Tied", wins: 12, losses: 3 }),
		]);

		const result = await repository.getBestPlayerOfLastCompletedWeek();

		expect(result).toHaveLength(2);
		expect(result[0]).toBeInstanceOf(PeriodUserStats);
		expect(result[0]).toEqual(
			PeriodUserStats.from({
				userId: "user-fuku",
				username: "Fuku",
				points: 33,
				wins: 11,
				losses: 4,
				from: "2026-08-31",
				to: "2026-09-06",
			}),
		);
		expect(result[1].userId).toBe("user-tied");
		expect(result[1].points).toBe(33);
	});

	it("returns an empty list when nobody played in the target week", async () => {
		querySpy.mockResolvedValueOnce([]);

		expect(await repository.getBestPlayerOfLastCompletedWeek()).toEqual([]);
	});
});
