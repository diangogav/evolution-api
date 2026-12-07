import { describe, expect, it } from "bun:test";

import { economyRange } from "../../../../../src/modules/economy-stats/domain/EconomyRange";
import {
	type BuyerTotals,
	buildEconomyReport,
	type EconomyFigures,
	economyQuery,
	rankBuyers,
	sortStore,
	type StoreItemSales,
} from "../../../../../src/modules/economy-stats/domain/EconomyReport";

const NOW = new Date("2026-12-07T12:00:00.000Z");

const EMPTY: EconomyFigures = {
	daily: [],
	kindUsers: [],
	earners: 0,
	spenders: 0,
	balances: { total: 0, holders: [], activeLast7Days: 0, onEvoduelLast30Days: 0 },
	store: [],
	buyers: [],
};

function item(overrides: Partial<StoreItemSales>): StoreItemSales {
	return {
		cosmeticId: "c",
		name: "Item",
		type: "AVATAR",
		price: 100,
		active: true,
		sales: 0,
		salesAllTime: 0,
		lastSoldAt: null,
		...overrides,
	};
}

function buyer(overrides: Partial<BuyerTotals>): BuyerTotals {
	return {
		userId: "u",
		username: null,
		purchases: 1,
		spent: 100,
		balance: 0,
		lastAt: NOW,
		...overrides,
	};
}

describe("economyQuery", () => {
	it("measures the activity windows back from the end of the range", () => {
		const query = economyQuery(economyRange(30, NOW));

		expect(query.holderThresholds).toEqual([200, 500, 1000]);
		expect(query.activeHolderThreshold).toBe(500);
		expect(query.activeSince.toISOString()).toBe("2026-11-30T12:00:00.000Z");
		expect(query.evoduelSince.toISOString()).toBe("2026-11-07T12:00:00.000Z");
		expect(query.buyersLimit).toBe(25);
	});
});

describe("buildEconomyReport", () => {
	it("folds daily kind totals into range totals, kinds and zero-filled days", () => {
		const range = economyRange(2, NOW);

		const report = buildEconomyReport(range, {
			...EMPTY,
			daily: [
				{ date: "2026-12-05", kind: "mission", earned: 100, spent: 0 },
				{ date: "2026-12-07", kind: "mission", earned: 50, spent: 0 },
				{ date: "2026-12-07", kind: "purchase", earned: 0, spent: 300 },
				{ date: "2026-12-07", kind: "achievement", earned: 500, spent: 0 },
			],
			kindUsers: [
				{ kind: "mission", users: 3 },
				{ kind: "purchase", users: 1 },
				{ kind: "achievement", users: 2 },
			],
			earners: 4,
			spenders: 1,
		});

		expect(report.range).toEqual({ earned: 650, spent: 300, earners: 4, spenders: 1 });
		expect(report.byKind).toEqual([
			{ kind: "achievement", earned: 500, spent: 0, users: 2 },
			{ kind: "mission", earned: 150, spent: 0, users: 3 },
			{ kind: "purchase", earned: 0, spent: 300, users: 1 },
		]);
		expect(report.byDay).toEqual([
			{ date: "2026-12-05", earned: 100, spent: 0 },
			{ date: "2026-12-06", earned: 0, spent: 0 },
			{ date: "2026-12-07", earned: 550, spent: 300 },
		]);
	});

	it("orders holders by threshold", () => {
		const report = buildEconomyReport(economyRange(1, NOW), {
			...EMPTY,
			balances: {
				total: 10,
				holders: [
					{ atLeast: 1000, users: 1 },
					{ atLeast: 200, users: 5 },
				],
				activeLast7Days: 2,
				onEvoduelLast30Days: 1,
			},
		});

		expect(report.balances.holders.map((holder) => holder.atLeast)).toEqual([200, 1000]);
		expect(report.balances.activeLast7Days).toBe(2);
	});
});

describe("sortStore", () => {
	it("puts best sellers first, then sorts by name", () => {
		const sorted = sortStore([
			item({ cosmeticId: "a", name: "Zeta", sales: 1 }),
			item({ cosmeticId: "b", name: "Beta", sales: 0 }),
			item({ cosmeticId: "c", name: "Alpha", sales: 0 }),
			item({ cosmeticId: "d", name: "Omega", sales: 4 }),
		]);

		expect(sorted.map((entry) => entry.cosmeticId)).toEqual(["d", "a", "c", "b"]);
	});
});

describe("rankBuyers", () => {
	it("ranks by purchases, then essence spent, then id, keeping at most 25", () => {
		const many = Array.from({ length: 30 }, (_, index) =>
			buyer({ userId: `u${String(index).padStart(2, "0")}`, purchases: 1 }),
		);
		const ranked = rankBuyers([
			...many,
			buyer({ userId: "top", purchases: 5, spent: 100 }),
			buyer({ userId: "second", purchases: 5, spent: 50 }),
		]);

		expect(ranked).toHaveLength(25);
		expect(ranked.slice(0, 3).map((entry) => entry.userId)).toEqual(["top", "second", "u00"]);
	});
});
