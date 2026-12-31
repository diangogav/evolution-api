import type { BotLookItem } from "./BotLook";
import { LoadoutItem } from "./Loadout";

// Slots equipped by a WindBot bot in one of its looks, keyed by its id in the bot
// catalog. Bots are not users, so their loadouts live apart from user_loadouts.
export interface BotLoadoutRepository {
	findByBotName(botName: string, look: string): Promise<LoadoutItem[]>;
}

// Kept apart from `BotLoadoutRepository` because only admin reads need every bot.
export interface BotLoadoutListing {
	list(): Promise<{ botName: string; cosmeticId: string }[]>;
}

// What the sync with the bot catalog needs: the looks stored, the items that name a
// cosmetic this API has, and a replacement of everything in one transaction.
export interface BotLookStore {
	current(): Promise<BotLookItem[]>;
	withKnownCosmetic(items: readonly BotLookItem[]): Promise<BotLookItem[]>;
	replaceAll(items: readonly BotLookItem[]): Promise<void>;
}
