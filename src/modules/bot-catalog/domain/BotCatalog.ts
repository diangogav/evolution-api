export interface LocalizedName {
	readonly en: string;
	readonly es: string;
}

/** A named appearance of a bot: the character it plays and one cosmetic per slot. */
export interface BotLook {
	readonly name: LocalizedName | null;
	/** Asset reference of the cosmetics bucket, by slot (`avatar`, `playmat`...). */
	readonly cosmetics: Readonly<Record<string, string>>;
}

/** A duel bot as evolution-assets lists it in `bots/catalog.json`. */
export interface CatalogBot {
	/** The fixed identifier: what a join command and a reserved duel name. */
	readonly id: string;
	/** The player name the bot joins a room with is `name.en`. */
	readonly name: LocalizedName;
	readonly format: string;
	readonly queue: boolean;
	readonly listed: boolean;
	readonly looks: Readonly<Record<string, BotLook>>;
}

export interface BotCatalogSource {
	load(): Promise<readonly CatalogBot[]>;
}
