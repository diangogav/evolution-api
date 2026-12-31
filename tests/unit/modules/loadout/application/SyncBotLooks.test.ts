import { describe, expect, it } from "bun:test";

import { CosmeticType } from "../../../../../src/modules/catalog/domain/CosmeticType";
import { SyncBotLooks } from "../../../../../src/modules/loadout/application/SyncBotLooks";
import type { BotLookStore } from "../../../../../src/modules/loadout/domain/BotLoadoutRepository";
import {
	type BotLookItem,
	type BotLookSpec,
	botLookItems,
} from "../../../../../src/modules/loadout/domain/BotLook";

const FENN_ADVENT: BotLookSpec = {
	botName: "AdvFenn",
	look: "advent-2026",
	cosmetics: { avatar: "avatars/advent-fenn/", ambience: "ambience/snowfall/" },
};
const FENN_DEFAULT: BotLookSpec = { botName: "AdvFenn", look: "default", cosmetics: {} };

const avatar: BotLookItem = {
	botName: "AdvFenn",
	look: "advent-2026",
	cosmeticType: CosmeticType.AVATAR,
	assetRef: "avatars/advent-fenn/",
};
const snow: BotLookItem = {
	botName: "AdvFenn",
	look: "advent-2026",
	cosmeticType: CosmeticType.AMBIENCE,
	assetRef: "ambience/snowfall/",
};

class FakeStore implements BotLookStore {
	replaced: BotLookItem[][] = [];

	constructor(
		private stored: BotLookItem[],
		private readonly published: ReadonlySet<string>,
	) {}

	async current(): Promise<BotLookItem[]> {
		return this.stored;
	}

	async withKnownCosmetic(items: readonly BotLookItem[]): Promise<BotLookItem[]> {
		return items.filter((item) => this.published.has(item.assetRef));
	}

	async replaceAll(items: readonly BotLookItem[]): Promise<void> {
		this.stored = [...items];
		this.replaced.push([...items]);
	}
}

const sync = (specs: BotLookSpec[], store: BotLookStore) =>
	new SyncBotLooks({ load: async () => specs }, store).run();

describe("botLookItems", () => {
	it("gives one item per slot with the cosmetic type of the slot", () => {
		expect(botLookItems([FENN_ADVENT, FENN_DEFAULT]).items).toEqual([avatar, snow]);
	});

	it("leaves out a slot it has no type for and reports it", () => {
		const { items, unknownSlots } = botLookItems([
			{ botName: "AdvFenn", look: "advent-2026", cosmetics: { hat: "hats/santa/" } },
		]);

		expect(items).toEqual([]);
		expect(unknownSlots).toEqual(["hat"]);
	});
});

describe("SyncBotLooks", () => {
	const published = new Set([avatar.assetRef, snow.assetRef]);

	it("replaces the stored looks when they differ from the catalog", async () => {
		const store = new FakeStore([], published);

		const result = await sync([FENN_ADVENT, FENN_DEFAULT], store);

		expect(result).toEqual({ status: "synced", items: 2, missing: [], unknownSlots: [] });
		expect(store.replaced).toEqual([[avatar, snow]]);
	});

	it("writes nothing when the stored looks already match, in any order", async () => {
		const store = new FakeStore([snow, avatar], published);

		const result = await sync([FENN_ADVENT], store);

		expect(result.status).toBe("unchanged");
		expect(store.replaced).toEqual([]);
	});

	it("removes a look the catalog no longer declares", async () => {
		const store = new FakeStore([avatar, snow], published);

		const result = await sync([FENN_DEFAULT], store);

		expect(result).toEqual({ status: "synced", items: 0, missing: [], unknownSlots: [] });
		expect(store.replaced).toEqual([[]]);
	});

	it("leaves out and reports a reference with no cosmetic here", async () => {
		const store = new FakeStore([], new Set([avatar.assetRef]));

		const result = await sync([FENN_ADVENT], store);

		expect(result.missing).toEqual(["ambience/snowfall/"]);
		expect(store.replaced).toEqual([[avatar]]);
	});

	it("touches nothing when the catalog cannot be read", async () => {
		const store = new FakeStore([avatar], published);
		const failing = new SyncBotLooks(
			{
				load: async () => {
					throw new Error("offline");
				},
			},
			store,
		);

		expect(failing.run()).rejects.toThrow("offline");
		expect(store.replaced).toEqual([]);
	});
});
