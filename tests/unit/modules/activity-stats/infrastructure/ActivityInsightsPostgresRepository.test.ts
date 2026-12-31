import { describe, expect, it, mock } from "bun:test";

import { ActivityInsightsPostgresRepository } from "../../../../../src/modules/activity-stats/infrastructure/ActivityInsightsPostgresRepository";
import { BOT_NAMES, LOAD_BOTS } from "../../bot-catalog/fakeBotRoster";

function managerReturning(...results: unknown[]) {
	const queue = [...results];
	return { query: mock(async (_sql: string, _params?: unknown[]) => queue.shift() ?? []) };
}

const WINDOW = {
	from: new Date("2026-12-04T00:00:00.000Z"),
	to: new Date("2026-12-04T18:41:00.000Z"),
};

describe("ActivityInsightsPostgresRepository", () => {
	it("counts a window with the bot roster as parameters and maps the row", async () => {
		const manager = managerReturning([
			{
				new_users: 36,
				active_players: 72,
				ranked_matches: 81,
				unranked_matches: 309,
				evoduel_ranked_matches: 6,
				evoduel_unranked_matches: 155,
				evoduel_unranked_vs_bots: 117,
			},
		]);

		const counts = await new ActivityInsightsPostgresRepository(LOAD_BOTS, manager).countWindow(
			WINDOW,
		);

		expect(counts).toEqual({
			newUsers: 36,
			activePlayers: 72,
			rankedMatches: 81,
			unrankedMatches: 309,
			evoduelRankedMatches: 6,
			evoduelUnrankedMatches: 155,
			evoduelUnrankedVsBots: 117,
		});
		const [, params] = manager.query.mock.calls[0];
		expect(params).toEqual(["2026-12-04T00:00:00.000Z", "2026-12-04T18:41:00.000Z", BOT_NAMES]);
	});

	it("answers zeros when the window has no row", async () => {
		const counts = await new ActivityInsightsPostgresRepository(
			LOAD_BOTS,
			managerReturning([]),
		).countWindow(WINDOW);

		expect(Object.values(counts).every((value) => value === 0)).toBe(true);
	});

	it("maps ban list counts", async () => {
		const manager = managerReturning([
			{ ban_list_name: "2026.10 TCG", ranked_matches: 67, unranked_matches: 40 },
		]);

		expect(
			await new ActivityInsightsPostgresRepository(LOAD_BOTS, manager).countBanLists(WINDOW),
		).toEqual([{ banListName: "2026.10 TCG", rankedMatches: 67, unrankedMatches: 40 }]);
	});

	it("reads hourly cells and players in the requested time zone", async () => {
		const manager = managerReturning(
			[
				{
					ban_list_name: "Edison",
					hour: 21,
					weekday: 3,
					ranked_matches: 4,
					unranked_matches: 1,
				},
			],
			[{ ban_list_name: "Edison", hour: 21, players: 3 }],
		);

		const counts = await new ActivityInsightsPostgresRepository(LOAD_BOTS, manager).countHourly(
			WINDOW,
			"America/Caracas",
		);

		expect(counts).toEqual({
			cells: [
				{ banListName: "Edison", hour: 21, weekday: 3, rankedMatches: 4, unrankedMatches: 1 },
			],
			players: [{ banListName: "Edison", hour: 21, players: 3 }],
		});
		for (const [, params] of manager.query.mock.calls) {
			expect(params).toEqual([
				"2026-12-04T00:00:00.000Z",
				"2026-12-04T18:41:00.000Z",
				"America/Caracas",
			]);
		}
	});
});
