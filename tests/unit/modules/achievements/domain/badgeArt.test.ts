import { describe, expect, it } from "bun:test";

import { createBadgeArtResolver } from "../../../../../src/modules/achievements/domain/badgeArt";

describe("createBadgeArtResolver", () => {
	const resolve = createBadgeArtResolver("https://cdn.example/cosmetics");

	it("builds the two sizes of a badge folder", () => {
		expect(resolve("achievements/first_win-v2/")).toEqual({
			src: "https://cdn.example/cosmetics/achievements/first_win-v2/128.webp",
			src2x: "https://cdn.example/cosmetics/achievements/first_win-v2/256.webp",
		});
	});

	it("returns null for an achievement without artwork", () => {
		expect(resolve(null)).toBeNull();
	});

	it("returns null for a ref that is not a badge folder", () => {
		expect(resolve("sleeves/abc/")).toBeNull();
		expect(resolve("achievements/first_win-v2")).toBeNull();
		expect(resolve("achievements/../sleeves/abc/")).toBeNull();
	});

	it("returns null when no public base URL is configured", () => {
		expect(createBadgeArtResolver(undefined)("achievements/first_win-v2/")).toBeNull();
	});
});
