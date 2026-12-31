import { CosmeticType } from "../../catalog";

/** The look a bot wears when nobody asks for another. */
export const DEFAULT_BOT_LOOK = "default";

/** A look key as the catalog writes it (`default`, `advent-2026`). */
export const BOT_LOOK_PATTERN = "^[a-z]+(-[a-z0-9]+)*$";

const SLOT_TYPES: Readonly<Record<string, CosmeticType>> = {
	avatar: CosmeticType.AVATAR,
	playmat: CosmeticType.PLAYMAT,
	sleeve: CosmeticType.SLEEVE,
	lane: CosmeticType.LANE,
	ambience: CosmeticType.AMBIENCE,
};

/** A look of a bot as the bot catalog declares it: an asset reference per slot. */
export interface BotLookSpec {
	readonly botName: string;
	readonly look: string;
	readonly cosmetics: Readonly<Record<string, string>>;
}

/** One cosmetic of one look of one bot. */
export interface BotLookItem {
	readonly botName: string;
	readonly look: string;
	readonly cosmeticType: CosmeticType;
	readonly assetRef: string;
}

export interface BotLooksSource {
	load(): Promise<readonly BotLookSpec[]>;
}

/** The items of the looks, and the slots this API has no cosmetic type for. */
export function botLookItems(specs: readonly BotLookSpec[]): {
	items: BotLookItem[];
	unknownSlots: string[];
} {
	const items: BotLookItem[] = [];
	const unknownSlots = new Set<string>();
	for (const spec of specs) {
		for (const [slot, assetRef] of Object.entries(spec.cosmetics)) {
			const cosmeticType = SLOT_TYPES[slot];
			if (!cosmeticType) {
				unknownSlots.add(slot);
				continue;
			}
			items.push({ botName: spec.botName, look: spec.look, cosmeticType, assetRef });
		}
	}

	return { items, unknownSlots: [...unknownSlots].sort() };
}

export const botLookItemKey = (item: BotLookItem): string =>
	`${item.botName}\u0000${item.look}\u0000${item.cosmeticType}\u0000${item.assetRef}`;
