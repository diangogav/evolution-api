import { describe, expect, it } from "bun:test";

import {
	type AdventActivity,
	buildAdventReport,
	type CalendarSummary,
	doorsClearedDistribution,
	essenceTotals,
	openDay,
	type PlayerProgress,
	rankLeaders,
} from "../../../../../src/modules/advent-stats/domain/AdventReport";

const START = new Date("2026-12-01T00:00:00.000Z");

const CALENDAR: CalendarSummary = {
	id: "advent-2026",
	name: "Aldea de Adviento",
	format: "goat",
	startsAt: START,
	endsAt: new Date("2026-12-31T00:00:00.000Z"),
	recoveryPrice: 60,
	doors: [
		{ day: 3, botName: "AdvC", prizeEssence: 60 },
		{ day: 1, botName: "AdvA", prizeEssence: 40 },
		{ day: 2, botName: "AdvB", prizeEssence: 50 },
	],
};

function player(overrides: Partial<PlayerProgress>): PlayerProgress {
	return {
		userId: "u",
		username: null,
		cleared: 0,
		attempts: 0,
		recoveries: 0,
		lastClearedAt: null,
		...overrides,
	};
}

const EMPTY: AdventActivity = { doors: [], duels: [], players: [], essence: [] };

describe("openDay", () => {
	it("is 0 before the start, then one more door every 24 hours, capped at the door count", () => {
		expect(openDay(START, 24, new Date("2026-11-30T23:59:59.000Z"))).toBe(0);
		expect(openDay(START, 24, START)).toBe(1);
		expect(openDay(START, 24, new Date("2026-12-07T12:00:00.000Z"))).toBe(7);
		expect(openDay(START, 24, new Date("2026-12-30T00:00:00.000Z"))).toBe(24);
	});
});

describe("buildAdventReport", () => {
	it("lists every catalog door by day with its activity, zero-filled", () => {
		const report = buildAdventReport(
			CALENDAR,
			{
				...EMPTY,
				doors: [
					{ day: 1, players: 5, cleared: 4, recovered: 1, attempts: 7, returning: 3 },
					{ day: 2, players: 3, cleared: 2, recovered: 0, attempts: 4, returning: 2 },
				],
				duels: [
					{ day: 1, outcome: "win", duels: 4 },
					{ day: 1, outcome: "loss", duels: 2 },
					{ day: 1, outcome: "player_void", duels: 1 },
					{ day: 2, outcome: "void", duels: 1 },
					{ day: 2, outcome: "unknown", duels: 9 },
				],
			},
			new Date("2026-12-02T08:00:00.000Z"),
		);

		expect(report.openDay).toBe(2);
		expect(report.doors).toEqual([
			{
				day: 1,
				botName: "AdvA",
				prizeEssence: 40,
				open: true,
				players: 5,
				cleared: 4,
				recovered: 1,
				attempts: 7,
				duels: { win: 4, loss: 2, void: 0, playerVoid: 1 },
				returning: 0,
			},
			{
				day: 2,
				botName: "AdvB",
				prizeEssence: 50,
				open: true,
				players: 3,
				cleared: 2,
				recovered: 0,
				attempts: 4,
				duels: { win: 0, loss: 0, void: 1, playerVoid: 0 },
				returning: 2,
			},
			{
				day: 3,
				botName: "AdvC",
				prizeEssence: 60,
				open: false,
				players: 0,
				cleared: 0,
				recovered: 0,
				attempts: 0,
				duels: { win: 0, loss: 0, void: 0, playerVoid: 0 },
				returning: 0,
			},
		]);
	});

	it("summarizes players and essence", () => {
		const report = buildAdventReport(
			CALENDAR,
			{
				...EMPTY,
				players: [
					player({ userId: "a", cleared: 2 }),
					player({ userId: "b", cleared: 0 }),
					player({ userId: "c", cleared: 1 }),
				],
				essence: [
					{ segment: "door", total: 90 },
					{ segment: "die", total: 30 },
					{ segment: "recover", total: -60 },
				],
			},
			START,
		);

		expect(report.players).toEqual({
			total: 3,
			clearedAny: 2,
			byDoorsCleared: [
				{ doors: 1, players: 1 },
				{ doors: 2, players: 1 },
			],
		});
		expect(report.essence).toEqual({ prizes: 90, die: 30, recoveries: 60 });
	});
});

describe("doorsClearedDistribution", () => {
	it("counts players per number of doors cleared, ascending, leaving out zero", () => {
		expect(
			doorsClearedDistribution([
				player({ cleared: 3 }),
				player({ cleared: 1 }),
				player({ cleared: 3 }),
				player({ cleared: 0 }),
			]),
		).toEqual([
			{ doors: 1, players: 1 },
			{ doors: 3, players: 2 },
		]);
	});
});

describe("essenceTotals", () => {
	it("reports zero for segments without movements", () => {
		expect(essenceTotals([])).toEqual({ prizes: 0, die: 0, recoveries: 0 });
	});
});

describe("rankLeaders", () => {
	it("orders by doors cleared, then earliest last clear, players without clears last", () => {
		const ranked = rankLeaders([
			player({ userId: "none", cleared: 0 }),
			player({
				userId: "late",
				cleared: 2,
				lastClearedAt: new Date("2026-12-02T10:00:00.000Z"),
			}),
			player({
				userId: "early",
				cleared: 2,
				lastClearedAt: new Date("2026-12-02T08:00:00.000Z"),
			}),
			player({ userId: "top", cleared: 3, lastClearedAt: new Date("2026-12-03T00:00:00.000Z") }),
		]);

		expect(ranked.map((entry) => entry.userId)).toEqual(["top", "early", "late", "none"]);
	});

	it("keeps at most 30 players", () => {
		const players = Array.from({ length: 40 }, (_, index) => player({ userId: `u${index}` }));
		expect(rankLeaders(players)).toHaveLength(30);
	});
});
