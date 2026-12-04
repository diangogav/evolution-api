import { describe, expect, it } from "bun:test";

import type { PlayerMatch } from "../../../../../src/modules/player-insights/domain/PlayerMatch";
import {
	buildPlayerActivity,
	profileRange,
} from "../../../../../src/modules/player-insights/domain/PlayerProfile";

function match(overrides: Partial<PlayerMatch>): PlayerMatch {
	return {
		at: new Date("2026-12-03T10:00:00.000Z"),
		ranked: true,
		banListName: "2026.10 TCG",
		rival: { name: "Rival", userId: "u-r", kind: "account" },
		won: true,
		client: "classic",
		...overrides,
	};
}

const RANGE = {
	from: new Date("2026-12-02T12:00:00.000Z"),
	to: new Date("2026-12-04T12:00:00.000Z"),
};

describe("profileRange", () => {
	it("covers the last N days up to now", () => {
		expect(profileRange(new Date("2026-12-04T12:00:00.000Z"), 2)).toEqual(RANGE);
	});
});

describe("buildPlayerActivity", () => {
	it("zero-fills one entry per UTC date of the range", () => {
		const activity = buildPlayerActivity(
			[match({}), match({ ranked: false, at: new Date("2026-12-03T23:59:00.000Z") })],
			RANGE,
		);

		expect(activity.byDay).toEqual([
			{ date: "2026-12-02", rankedMatches: 0, unrankedMatches: 0 },
			{ date: "2026-12-03", rankedMatches: 1, unrankedMatches: 1 },
			{ date: "2026-12-04", rankedMatches: 0, unrankedMatches: 0 },
		]);
	});

	it("totals ranked and unranked matches and wins", () => {
		const activity = buildPlayerActivity(
			[
				match({ won: true }),
				match({ won: false }),
				match({ ranked: false, won: true }),
				match({ ranked: false, won: false }),
				match({ ranked: false, won: false }),
			],
			RANGE,
		);

		expect(activity.totals).toEqual({
			rankedMatches: 2,
			rankedWins: 1,
			unrankedMatches: 3,
			unrankedWins: 1,
		});
	});

	it("groups formats and clients busiest first", () => {
		const activity = buildPlayerActivity(
			[
				match({ banListName: "Edison", client: "evoduel" }),
				match({ banListName: "TCG", won: false }),
				match({ banListName: "TCG", ranked: false }),
			],
			RANGE,
		);

		expect(activity.byFormat).toEqual([
			{ banListName: "TCG", rankedMatches: 1, unrankedMatches: 1, wins: 1 },
			{ banListName: "Edison", rankedMatches: 1, unrankedMatches: 0, wins: 1 },
		]);
		expect(activity.byClient).toEqual([
			{ client: "classic", matches: 2 },
			{ client: "evoduel", matches: 1 },
		]);
	});

	it("ranks rivals by matches, keeping accounts apart by id and the rest by name and kind", () => {
		const activity = buildPlayerActivity(
			[
				match({ rival: { name: "Blackwing", userId: null, kind: "bot" } }),
				match({ rival: { name: "Blackwing", userId: null, kind: "bot" }, won: false }),
				match({ rival: { name: "Dizzy", userId: "u-1", kind: "account" } }),
				match({ rival: { name: "Dizzy", userId: "u-2", kind: "account" } }),
			],
			RANGE,
		);

		expect(activity.rivals).toEqual([
			{ name: "Blackwing", userId: null, kind: "bot", matches: 2, wins: 1 },
			{ name: "Dizzy", userId: "u-1", kind: "account", matches: 1, wins: 1 },
			{ name: "Dizzy", userId: "u-2", kind: "account", matches: 1, wins: 1 },
		]);
	});

	it("keeps the 15 most frequent rivals and the 25 latest matches, newest first", () => {
		const matches = Array.from({ length: 30 }, (_, index) =>
			match({
				at: new Date(Date.UTC(2026, 11, 3, 0, index)),
				rival: { name: `R${index}`, userId: null, kind: "unregistered" },
			}),
		);

		const activity = buildPlayerActivity(matches, RANGE);

		expect(activity.rivals).toHaveLength(15);
		expect(activity.recentMatches).toHaveLength(25);
		expect(activity.recentMatches[0]).toEqual({
			at: "2026-12-03T00:29:00.000Z",
			ranked: true,
			banListName: "2026.10 TCG",
			rival: "R29",
			rivalKind: "unregistered",
			won: true,
			client: "classic",
		});
	});
});
