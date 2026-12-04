import { describe, expect, it } from "bun:test";

import {
	pulseWindows,
	sortBanListCounts,
} from "../../../../../src/modules/activity-stats/domain/ActivityPulse";

describe("pulseWindows", () => {
	it("compares today so far with yesterday up to the same time of day", () => {
		const windows = pulseWindows(new Date("2026-12-04T18:41:00.000Z"));

		expect(windows.today).toEqual({
			from: new Date("2026-12-04T00:00:00.000Z"),
			to: new Date("2026-12-04T18:41:00.000Z"),
		});
		expect(windows.yesterday).toEqual({
			from: new Date("2026-12-03T00:00:00.000Z"),
			to: new Date("2026-12-03T18:41:00.000Z"),
		});
	});

	it("starts the day at UTC midnight across month boundaries", () => {
		const windows = pulseWindows(new Date("2026-12-01T00:05:00.000Z"));

		expect(windows.yesterday.from).toEqual(new Date("2026-11-30T00:00:00.000Z"));
		expect(windows.yesterday.to).toEqual(new Date("2026-11-30T00:05:00.000Z"));
	});
});

describe("sortBanListCounts", () => {
	it("puts the busiest ban list first and breaks ties by name", () => {
		const sorted = sortBanListCounts([
			{ banListName: "Edison", rankedMatches: 7, unrankedMatches: 0 },
			{ banListName: "TCG", rankedMatches: 67, unrankedMatches: 40 },
			{ banListName: "Goat", rankedMatches: 0, unrankedMatches: 7 },
		]);

		expect(sorted.map((entry) => entry.banListName)).toEqual(["TCG", "Edison", "Goat"]);
	});
});
