import { describe, expect, it } from "bun:test";

import {
	containsPattern,
	normalizeSearchQuery,
} from "../../../../../src/modules/player-insights/domain/PlayerSearch";

describe("normalizeSearchQuery", () => {
	it("trims and collapses inner spaces", () => {
		expect(normalizeSearchQuery("  dizzy  ")).toBe("dizzy");
		expect(normalizeSearchQuery("Duelista   95")).toBe("Duelista 95");
	});

	it("answers null for queries shorter than 2 or longer than 40 characters", () => {
		expect(normalizeSearchQuery(" a ")).toBeNull();
		expect(normalizeSearchQuery("x".repeat(41))).toBeNull();
		expect(normalizeSearchQuery("x".repeat(40))).toBe("x".repeat(40));
	});
});

describe("containsPattern", () => {
	it("wraps the text for ILIKE and escapes its wildcards", () => {
		expect(containsPattern("dizzy")).toBe("%dizzy%");
		expect(containsPattern("50%_off\\")).toBe("%50\\%\\_off\\\\%");
	});
});
