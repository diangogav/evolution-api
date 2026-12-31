import type { BotLookStore } from "../domain/BotLoadoutRepository";
import {
	type BotLookItem,
	type BotLooksSource,
	botLookItemKey,
	botLookItems,
} from "../domain/BotLook";

export interface SyncBotLooksResult {
	status: "unchanged" | "synced";
	/** Cosmetics the bots wear after the sync, over every look. */
	items: number;
	/** Asset references of the catalog with no cosmetic of that slot's type here. */
	missing: string[];
	unknownSlots: string[];
}

/**
 * Makes the stored looks of the bots equal to the bot catalog. A reference with no
 * cosmetic here is left out and reported, so a look can be declared before its art is
 * published. Nothing is written when the looks already match.
 */
export class SyncBotLooks {
	constructor(
		private readonly source: BotLooksSource,
		private readonly store: BotLookStore,
	) {}

	async run(): Promise<SyncBotLooksResult> {
		const { items: declared, unknownSlots } = botLookItems(await this.source.load());
		const [wanted, current] = await Promise.all([
			this.store.withKnownCosmetic(declared),
			this.store.current(),
		]);
		const wantedKeys = new Set(wanted.map(botLookItemKey));
		const missing = [
			...new Set(
				declared
					.filter((item) => !wantedKeys.has(botLookItemKey(item)))
					.map((item) => item.assetRef),
			),
		].sort();
		const result = { items: wanted.length, missing, unknownSlots };
		if (sameItems(current, wantedKeys)) return { status: "unchanged", ...result };

		await this.store.replaceAll(wanted);

		return { status: "synced", ...result };
	}
}

function sameItems(current: readonly BotLookItem[], wantedKeys: ReadonlySet<string>): boolean {
	return (
		current.length === wantedKeys.size &&
		current.every((item) => wantedKeys.has(botLookItemKey(item)))
	);
}
