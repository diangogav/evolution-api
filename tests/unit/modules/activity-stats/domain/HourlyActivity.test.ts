import { describe, expect, it } from "bun:test";

import {
	buildHourlyReport,
	hourlyRange,
	isValidTimeZone,
} from "../../../../../src/modules/activity-stats/domain/HourlyActivity";

describe("hourlyRange", () => {
	it("covers the last N days up to now", () => {
		expect(hourlyRange(new Date("2026-12-04T18:00:00.000Z"), 30)).toEqual({
			from: new Date("2026-11-04T18:00:00.000Z"),
			to: new Date("2026-12-04T18:00:00.000Z"),
		});
	});
});

describe("isValidTimeZone", () => {
	it("accepts IANA zones and rejects unknown ones", () => {
		expect(isValidTimeZone("America/Caracas")).toBe(true);
		expect(isValidTimeZone("UTC")).toBe(true);
		expect(isValidTimeZone("Mars/Olympus")).toBe(false);
		expect(isValidTimeZone("")).toBe(false);
	});
});

describe("buildHourlyReport", () => {
	it("zero-fills 24 hours and 7 weekdays per ban list and sums weekdays from the cells", () => {
		const [edison] = buildHourlyReport(
			[
				{ banListName: "Edison", hour: 17, weekday: 3, rankedMatches: 4, unrankedMatches: 1 },
				{ banListName: "Edison", hour: 17, weekday: 5, rankedMatches: 2, unrankedMatches: 0 },
				{ banListName: "Edison", hour: 9, weekday: 3, rankedMatches: 1, unrankedMatches: 2 },
			],
			[{ banListName: "Edison", hour: 17, players: 5 }],
		);

		expect(edison?.banListName).toBe("Edison");
		expect(edison?.rankedMatches).toBe(7);
		expect(edison?.unrankedMatches).toBe(3);
		expect(edison?.hours).toHaveLength(24);
		expect(edison?.hours[17]).toEqual({
			hour: 17,
			rankedMatches: 6,
			unrankedMatches: 1,
			players: 5,
		});
		expect(edison?.hours[9]).toEqual({ hour: 9, rankedMatches: 1, unrankedMatches: 2, players: 0 });
		expect(edison?.hours[0]).toEqual({ hour: 0, rankedMatches: 0, unrankedMatches: 0, players: 0 });
		expect(edison?.weekdays.map((day) => day.weekday)).toEqual([1, 2, 3, 4, 5, 6, 7]);
		expect(edison?.weekdays[2]).toEqual({ weekday: 3, rankedMatches: 5, unrankedMatches: 3 });
		expect(edison?.weekdays[4]).toEqual({ weekday: 5, rankedMatches: 2, unrankedMatches: 0 });
	});

	it("sorts ban lists by total matches, busiest first", () => {
		const report = buildHourlyReport(
			[
				{ banListName: "Goat", hour: 1, weekday: 1, rankedMatches: 0, unrankedMatches: 2 },
				{ banListName: "TCG", hour: 1, weekday: 1, rankedMatches: 9, unrankedMatches: 0 },
			],
			[],
		);

		expect(report.map((entry) => entry.banListName)).toEqual(["TCG", "Goat"]);
	});

	it("ignores cells outside the hour and weekday ranges", () => {
		const [entry] = buildHourlyReport(
			[
				{ banListName: "TCG", hour: 24, weekday: 1, rankedMatches: 9, unrankedMatches: 0 },
				{ banListName: "TCG", hour: 2, weekday: 0, rankedMatches: 9, unrankedMatches: 0 },
				{ banListName: "TCG", hour: 2, weekday: 2, rankedMatches: 1, unrankedMatches: 0 },
			],
			[],
		);

		expect(entry?.rankedMatches).toBe(1);
	});
});
