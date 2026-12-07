import { describe, expect, it } from "bun:test";

import { GetEconomyStats } from "../../../../../src/modules/economy-stats/application/GetEconomyStats";
import type {
	EconomyFigures,
	EconomyQuery,
	EconomyStatsRepository,
} from "../../../../../src/modules/economy-stats/domain/EconomyReport";
import { InvalidArgumentError } from "../../../../../src/shared/errors/InvalidArgumentError";

const NOW = new Date("2026-12-07T12:00:00.000Z");

const FIGURES: EconomyFigures = {
	daily: [{ date: "2026-12-07", kind: "purchase", earned: 0, spent: 300 }],
	kindUsers: [{ kind: "purchase", users: 1 }],
	earners: 0,
	spenders: 1,
	balances: {
		total: 900,
		holders: [{ atLeast: 500, users: 1 }],
		activeLast7Days: 1,
		onEvoduelLast30Days: 0,
	},
	store: [
		{
			cosmeticId: "c1",
			name: "Hollow Revenant",
			type: "AVATAR",
			price: 300,
			active: true,
			sales: 1,
			salesAllTime: 2,
			lastSoldAt: new Date("2026-12-07T10:00:00.000Z"),
		},
		{
			cosmeticId: "c2",
			name: "Unsold",
			type: "SLEEVE",
			price: 500,
			active: false,
			sales: 0,
			salesAllTime: 0,
			lastSoldAt: null,
		},
	],
	buyers: [
		{
			userId: "u1",
			username: "Chazz_666",
			purchases: 1,
			spent: 300,
			balance: 900,
			lastAt: new Date("2026-12-07T10:00:00.000Z"),
		},
	],
};

function fakeRepository() {
	const queries: EconomyQuery[] = [];
	const repository: EconomyStatsRepository = {
		read: async (query) => {
			queries.push(query);
			return FIGURES;
		},
	};
	return { repository, queries };
}

describe("GetEconomyStats", () => {
	it("defaults to 30 days and serializes the report", async () => {
		const { repository, queries } = fakeRepository();

		const result = await new GetEconomyStats(repository).run({ now: NOW });

		expect(queries[0]?.range.from.toISOString()).toBe("2026-11-07T12:00:00.000Z");
		expect(result.from).toBe("2026-11-07T12:00:00.000Z");
		expect(result.to).toBe("2026-12-07T12:00:00.000Z");
		expect(result.byDay).toHaveLength(31);
		expect(result.byDay[30]).toEqual({ date: "2026-12-07", earned: 0, spent: 300 });
		expect(result.range).toEqual({ earned: 0, spent: 300, earners: 0, spenders: 1 });
		expect(result.balances).toEqual({
			total: 900,
			holders: [{ atLeast: 500, users: 1 }],
			holders500ActiveLast7Days: 1,
			holders500OnEvoduelLast30Days: 0,
		});
		expect(result.store.map((entry) => entry.lastSoldAt)).toEqual([
			"2026-12-07T10:00:00.000Z",
			null,
		]);
		expect(result.buyers).toEqual([
			{
				userId: "u1",
				username: "Chazz_666",
				purchases: 1,
				spent: 300,
				balance: 900,
				lastAt: "2026-12-07T10:00:00.000Z",
			},
		]);
	});

	it("rejects a day count outside 1..365 without reading", async () => {
		const { repository, queries } = fakeRepository();
		const useCase = new GetEconomyStats(repository);

		await expect(useCase.run({ days: 0, now: NOW })).rejects.toThrow(InvalidArgumentError);
		await expect(useCase.run({ days: 366, now: NOW })).rejects.toThrow(InvalidArgumentError);
		expect(queries).toHaveLength(0);
	});
});
