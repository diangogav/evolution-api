import { describe, expect, it, mock } from "bun:test";

import { PlayerInsightsPostgresRepository } from "../../../../../src/modules/player-insights/infrastructure/PlayerInsightsPostgresRepository";

function managerReturning(...results: unknown[]) {
	const queue = [...results];
	return { query: mock(async (_sql: string, _params?: unknown[]) => queue.shift() ?? []) };
}

const RANGE = {
	from: new Date("2026-11-04T18:00:00.000Z"),
	to: new Date("2026-12-04T18:00:00.000Z"),
};

describe("PlayerInsightsPostgresRepository", () => {
	it("splits simple-array columns, keeping empty client slots aligned with names", async () => {
		const at = new Date("2026-12-04T01:22:43.000Z");
		const manager = managerReturning(
			[
				{
					at,
					ban_list_name: "2026.10 TCG",
					opponent_names: "Dizzy",
					opponent_ids: "u-dizzy",
					winner: true,
					client: null,
				},
			],
			[
				{
					at,
					ban_list_name: "N/A",
					player_names: "Rictalagate",
					opponent_names: "Labrynth",
					player_ids: "u-ric",
					opponent_ids: "",
					player_clients: "evoduel",
					opponent_clients: "",
					winner_team: 0,
				},
			],
		);

		const records = await new PlayerInsightsPostgresRepository(manager).accountMatches(
			"u-ric",
			RANGE,
		);

		expect(records.ranked).toEqual([
			{
				at,
				banListName: "2026.10 TCG",
				opponentNames: ["Dizzy"],
				opponentIds: ["u-dizzy"],
				won: true,
				client: null,
			},
		]);
		expect(records.unranked[0]?.opponentIds).toEqual([]);
		expect(records.unranked[0]?.opponentClients).toEqual([]);
		expect(records.unranked[0]?.playerClients).toEqual(["evoduel"]);
		for (const [, params] of manager.query.mock.calls) {
			expect(params).toEqual(["u-ric", "2026-11-04T18:00:00.000Z", "2026-12-04T18:00:00.000Z"]);
		}
	});

	it("keeps an empty client slot of a tag side", async () => {
		const manager = managerReturning([
			{
				at: new Date(),
				ban_list_name: "TCG",
				player_names: "A,B",
				opponent_names: "C,D",
				player_ids: "",
				opponent_ids: "u-c,u-d",
				player_clients: "evoduel,",
				opponent_clients: ",",
				winner_team: 1,
			},
		]);

		const [record] = await new PlayerInsightsPostgresRepository(manager).unregisteredMatches(
			"A",
			RANGE,
		);

		expect(record?.playerClients).toEqual(["evoduel", ""]);
		expect(record?.opponentClients).toEqual(["", ""]);
		expect(record?.opponentIds).toEqual(["u-c", "u-d"]);
	});

	it("passes search patterns and limits, and maps hits", async () => {
		const createdAt = new Date("2026-10-16T00:00:00.000Z");
		const manager = managerReturning(
			[
				{
					id: "u-1",
					username: "Dizzy",
					created_at: createdAt,
					email_verified_at: null,
					discord_id: null,
					banned: false,
					matched_previous_name: null,
					last_played_at: null,
				},
			],
			[{ name: "OogaBooga09", games: 108, last_played_at: createdAt, clients: null }],
		);
		const repository = new PlayerInsightsPostgresRepository(manager);

		const accounts = await repository.searchAccounts("%dizzy%", 20);
		const names = await repository.searchUnregistered("%oo%", RANGE.from, 40);

		expect(accounts[0]).toEqual({
			id: "u-1",
			username: "Dizzy",
			createdAt,
			emailVerifiedAt: null,
			discordId: null,
			banned: false,
			lastPlayedAt: null,
			matchedPreviousName: null,
		});
		expect(names).toEqual([
			{ name: "OogaBooga09", games: 108, lastPlayedAt: createdAt, clients: [] },
		]);
		expect(manager.query.mock.calls[0]?.[1]).toEqual(["%dizzy%", 20]);
		expect(manager.query.mock.calls[1]?.[1]).toEqual(["%oo%", "2026-11-04T18:00:00.000Z", 40]);
	});

	it("answers null for an unknown account and empty totals without a row", async () => {
		const repository = new PlayerInsightsPostgresRepository(managerReturning([], []));

		expect(await repository.findAccount("ghost")).toBeNull();
		expect(await repository.accountTotals("ghost")).toEqual({
			allTimeRankedMatches: 0,
			firstPlayedAt: null,
			lastPlayedAt: null,
		});
	});

	it("passes the excluded id and limit to the lookalike query", async () => {
		const manager = managerReturning([{ id: "u-2", username: "RjDizzy", banned: false }]);

		const lookalikes = await new PlayerInsightsPostgresRepository(manager).lookalikes(
			"Dizzy",
			"u-1",
			10,
		);

		expect(lookalikes).toEqual([{ id: "u-2", username: "RjDizzy", banned: false }]);
		expect(manager.query.mock.calls[0]?.[1]).toEqual(["Dizzy", "u-1", 10]);
	});
});
