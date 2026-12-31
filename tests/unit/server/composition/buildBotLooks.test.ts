import { describe, expect, it } from "bun:test";

import type { CatalogBot } from "../../../../src/modules/bot-catalog";
import { botLooksOf } from "../../../../src/server/composition/buildBotLooks";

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
			cosmetics: { avatar: "avatars/advent-fenn/" },
		},
	},
};

describe("botLooksOf", () => {
	it("gives each look of each bot under the bot's id, not its name", async () => {
		const looks = await botLooksOf({ load: async () => [fenn] }).load();

		expect(looks).toEqual([
			{ botName: "AdvFenn", look: "default", cosmetics: {} },
			{ botName: "AdvFenn", look: "advent-2026", cosmetics: { avatar: "avatars/advent-fenn/" } },
		]);
	});
});
