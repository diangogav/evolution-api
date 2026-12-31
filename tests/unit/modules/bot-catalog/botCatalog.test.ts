import { describe, expect, it, mock } from "bun:test";

import { LoadBotRoster } from "../../../../src/modules/bot-catalog/application/LoadBotRoster";
import type { CatalogBot } from "../../../../src/modules/bot-catalog/domain/BotCatalog";
import { botRoster } from "../../../../src/modules/bot-catalog/domain/BotRoster";
import { CachedBotCatalogSource } from "../../../../src/modules/bot-catalog/infrastructure/CachedBotCatalogSource";
import {
	BOT_CATALOG_URL,
	HttpBotCatalogSource,
} from "../../../../src/modules/bot-catalog/infrastructure/HttpBotCatalogSource";
import {
	InvalidBotCatalogError,
	parseBotCatalog,
} from "../../../../src/modules/bot-catalog/infrastructure/parseBotCatalog";

const FENN = {
	id: "AdvFenn",
	name: { en: "Water Beatdown", es: "Agua de golpeo" },
	archetype: "water-beatdown",
	deck: "AdvFenn",
	format: "goat",
	difficulty: 1,
	queue: true,
	listed: false,
	looks: {
		default: {},
		"advent-2026": {
			name: { en: "Frostbite Fenn", es: "Fenn Escarcha" },
			avatar: "avatars/advent-fenn/",
			playmat: "playmats/frost-village-cenital/",
		},
	},
};

const fenn: CatalogBot = {
	id: "AdvFenn",
	name: { en: "Water Beatdown", es: "Agua de golpeo" },
	format: "goat",
	queue: true,
	listed: false,
	looks: {
		default: { name: null, cosmetics: {} },
		"advent-2026": {
			name: { en: "Frostbite Fenn", es: "Fenn Escarcha" },
			cosmetics: {
				avatar: "avatars/advent-fenn/",
				playmat: "playmats/frost-village-cenital/",
			},
		},
	},
};

describe("parseBotCatalog", () => {
	it("reads a bot with its names, flags and looks", () => {
		expect(parseBotCatalog({ version: 1, bots: [FENN] })).toEqual([fenn]);
	});

	it.each([
		["no bots", { version: 1, bots: [] }],
		["a payload that is not the catalog", ["AdvFenn"]],
		["a bot without id", { bots: [{ ...FENN, id: "" }] }],
		["a bot without format", { bots: [{ ...FENN, format: undefined }] }],
		["a name in one language only", { bots: [{ ...FENN, name: { en: "Water Beatdown" } }] }],
		["a bot without looks", { bots: [{ ...FENN, looks: undefined }] }],
		[
			"a cosmetic that is not a reference",
			{ bots: [{ ...FENN, looks: { default: { avatar: 3 } } }] },
		],
		["a repeated id", { bots: [FENN, FENN] }],
	])("refuses %s", (_case, payload) => {
		expect(() => parseBotCatalog(payload)).toThrow(InvalidBotCatalogError);
	});
});

describe("botRoster", () => {
	const roster = botRoster([fenn]);

	it("knows a bot by its id, its name and the name of each look", () => {
		expect(roster.has("AdvFenn")).toBe(true);
		expect(roster.has("Water Beatdown")).toBe(true);
		expect(roster.has("Frostbite Fenn")).toBe(true);
	});

	it("does not know a Spanish name nor a stranger", () => {
		expect(roster.has("Agua de golpeo")).toBe(false);
		expect(roster.has("Duelista 7627")).toBe(false);
	});

	it("lists each name once", () => {
		const twice = botRoster([fenn, { ...fenn, id: "Water Beatdown" }]);

		expect(twice.names).toEqual(["AdvFenn", "Water Beatdown", "Frostbite Fenn"]);
	});
});

describe("HttpBotCatalogSource", () => {
	it("reads the catalog of evolution-assets", async () => {
		const getJson = mock(async (_url: string): Promise<unknown> => ({ bots: [FENN] }));

		expect(await new HttpBotCatalogSource(getJson).load()).toEqual([fenn]);
		expect(getJson).toHaveBeenCalledWith(BOT_CATALOG_URL);
	});
});

describe("CachedBotCatalogSource", () => {
	function setup(loads: (() => Promise<readonly CatalogBot[]>)[]) {
		const clock = { now: 0 };
		const load = mock(async () => {
			const next = loads.shift();
			if (!next) throw new Error("no more loads");

			return next();
		});

		return { clock, load, source: new CachedBotCatalogSource({ load }, () => clock.now, 1000) };
	}

	it("reads the catalog once while it is fresh", async () => {
		const { source, load, clock } = setup([async () => [fenn]]);

		await source.load();
		clock.now = 999;

		expect(await source.load()).toEqual([fenn]);
		expect(load).toHaveBeenCalledTimes(1);
	});

	it("reads it again once it is stale", async () => {
		const { source, load, clock } = setup([async () => [fenn], async () => []]);

		await source.load();
		clock.now = 1000;

		expect(await source.load()).toEqual([]);
		expect(load).toHaveBeenCalledTimes(2);
	});

	it("answers the last good catalog when a refresh fails", async () => {
		const { source, clock } = setup([
			async () => [fenn],
			async () => {
				throw new Error("offline");
			},
		]);

		await source.load();
		clock.now = 5000;

		expect(await source.load()).toEqual([fenn]);
	});

	it("fails when the first read fails, and tries again on the next call", async () => {
		const { source } = setup([
			async () => {
				throw new Error("offline");
			},
			async () => [fenn],
		]);

		expect(source.load()).rejects.toThrow("offline");
		expect(await source.load()).toEqual([fenn]);
	});

	it("shares one read between callers that arrive together", async () => {
		const { source, load } = setup([async () => [fenn]]);

		await Promise.all([source.load(), source.load(), source.load()]);

		expect(load).toHaveBeenCalledTimes(1);
	});
});

describe("LoadBotRoster", () => {
	it("gives the roster of the catalog", async () => {
		const roster = await new LoadBotRoster({ load: async () => [fenn] }).run();

		expect(roster.has("Water Beatdown")).toBe(true);
	});
});
