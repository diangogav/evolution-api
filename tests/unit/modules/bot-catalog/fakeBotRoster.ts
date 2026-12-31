import type { BotRoster } from "../../../../src/modules/bot-catalog";

export const BOT_NAMES = ["Labrynth", "Blackwing", "AdvPina", "Plants & Beasts"];

export const BOTS: BotRoster = {
	names: BOT_NAMES,
	has: (name) => BOT_NAMES.includes(name),
};

export const LOAD_BOTS = { run: async () => BOTS };
