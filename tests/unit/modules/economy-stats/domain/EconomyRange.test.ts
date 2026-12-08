import { describe, expect, it } from "bun:test";

import { economyRange } from "../../../../../src/modules/economy-stats/domain/EconomyRange";

describe("economyRange", () => {
	it("spans days back from now and lists every UTC date it touches, both ends included", () => {
		const range = economyRange(2, new Date("2026-12-07T12:00:00.000Z"));

		expect(range.from.toISOString()).toBe("2026-12-05T12:00:00.000Z");
		expect(range.to.toISOString()).toBe("2026-12-07T12:00:00.000Z");
		expect(range.dates).toEqual(["2026-12-05", "2026-12-06", "2026-12-07"]);
	});

	it("crosses month boundaries", () => {
		const range = economyRange(1, new Date("2026-12-01T00:30:00.000Z"));

		expect(range.dates).toEqual(["2026-11-30", "2026-12-01"]);
	});

	it("rejects day counts outside 1..365", () => {
		const now = new Date("2026-12-07T12:00:00.000Z");
		expect(() => economyRange(0, now)).toThrow(RangeError);
		expect(() => economyRange(366, now)).toThrow(RangeError);
		expect(() => economyRange(1.5, now)).toThrow(RangeError);
	});
});
