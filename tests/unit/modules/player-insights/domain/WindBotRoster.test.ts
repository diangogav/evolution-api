import { describe, expect, it } from "bun:test";

import { isWindBotName } from "../../../../../src/modules/player-insights/domain/WindBotRoster";

describe("isWindBotName", () => {
	it("recognizes the bots the duel server spawns by name", () => {
		for (const name of [
			"Labrynth",
			"Sky Striker",
			"Joey",
			"Blackwing",
			"Time Wizard",
			"Labrynth Gen",
		]) {
			expect(isWindBotName(name)).toBe(true);
		}
	});

	it("recognizes advent bosses by their Adv prefix followed by a capital letter", () => {
		expect(isWindBotName("AdvPina")).toBe(true);
		expect(isWindBotName("AdvCarbon")).toBe(true);
		expect(isWindBotName("Adventurer")).toBe(false);
	});

	it("does not take players or near misses for bots", () => {
		expect(isWindBotName("Dizzy")).toBe(false);
		expect(isWindBotName("labrynth")).toBe(false);
		expect(isWindBotName("Duelista 9502")).toBe(false);
	});
});
