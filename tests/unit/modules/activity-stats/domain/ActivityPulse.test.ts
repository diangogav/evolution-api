import { describe, expect, it } from "bun:test";

import {
	pulseWindows,
	sortBanListCounts,
} from "../../../../../src/modules/activity-stats/domain/ActivityPulse";

describe("pulseWindows", () => {
	const now = new Date("2026-12-04T18:41:00.000Z");

	it("compares today so far with yesterday up to the same time of day", () => {
		expect(pulseWindows(now, "day")).toEqual({
			current: { from: new Date("2026-12-04T00:00:00.000Z"), to: now },
			previous: {
				from: new Date("2026-12-03T00:00:00.000Z"),
				to: new Date("2026-12-03T18:41:00.000Z"),
			},
		});
	});

	it("starts the day at UTC midnight across month boundaries", () => {
		const windows = pulseWindows(new Date("2026-12-01T00:05:00.000Z"), "day");

		expect(windows.previous.from).toEqual(new Date("2026-11-30T00:00:00.000Z"));
		expect(windows.previous.to).toEqual(new Date("2026-11-30T00:05:00.000Z"));
	});

	it("compares this week from Monday with last week up to the same day and time", () => {
		expect(pulseWindows(now, "week")).toEqual({
			current: { from: new Date("2026-11-30T00:00:00.000Z"), to: now },
			previous: {
				from: new Date("2026-11-23T00:00:00.000Z"),
				to: new Date("2026-11-27T18:41:00.000Z"),
			},
		});
	});

	it("treats Sunday as the last day of the week", () => {
		const windows = pulseWindows(new Date("2026-12-06T10:00:00.000Z"), "week");

		expect(windows.current.from).toEqual(new Date("2026-11-30T00:00:00.000Z"));
	});

	it("compares this month so far with last month up to the same elapsed time", () => {
		expect(pulseWindows(now, "month")).toEqual({
			current: { from: new Date("2026-12-01T00:00:00.000Z"), to: now },
			previous: {
				from: new Date("2026-11-01T00:00:00.000Z"),
				to: new Date("2026-11-04T18:41:00.000Z"),
			},
		});
	});

	it("caps the previous month at its end when it is shorter", () => {
		const windows = pulseWindows(new Date("2026-03-31T12:00:00.000Z"), "month");

		expect(windows.previous).toEqual({
			from: new Date("2026-02-01T00:00:00.000Z"),
			to: new Date("2026-03-01T00:00:00.000Z"),
		});
	});

	it("reaches back into the previous year in January", () => {
		const windows = pulseWindows(new Date("2027-01-10T00:00:00.000Z"), "month");

		expect(windows.previous.from).toEqual(new Date("2026-12-01T00:00:00.000Z"));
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
