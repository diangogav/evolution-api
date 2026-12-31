import type { BotLook, CatalogBot, LocalizedName } from "../domain/BotCatalog";

export class InvalidBotCatalogError extends Error {
	constructor(reason: string) {
		super(`Invalid bot catalog: ${reason}`);
		this.name = "InvalidBotCatalogError";
	}
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
	typeof value === "object" && value !== null && !Array.isArray(value);

function localizedName(value: unknown, where: string): LocalizedName {
	if (!isRecord(value) || typeof value.en !== "string" || typeof value.es !== "string") {
		throw new InvalidBotCatalogError(`${where} needs a name in en and es`);
	}
	if (value.en.trim() === "" || value.es.trim() === "") {
		throw new InvalidBotCatalogError(`${where} has an empty name`);
	}

	return { en: value.en, es: value.es };
}

function look(value: unknown, where: string): BotLook {
	if (!isRecord(value)) throw new InvalidBotCatalogError(`${where} is not an object`);
	const cosmetics: Record<string, string> = {};
	for (const [slot, ref] of Object.entries(value)) {
		if (slot === "name") continue;
		if (typeof ref !== "string" || ref === "") {
			throw new InvalidBotCatalogError(`${where}.${slot} is not an asset reference`);
		}
		cosmetics[slot] = ref;
	}

	return {
		name: value.name === undefined ? null : localizedName(value.name, where),
		cosmetics,
	};
}

function bot(value: unknown, index: number): CatalogBot {
	if (!isRecord(value)) throw new InvalidBotCatalogError(`bot ${index} is not an object`);
	const { id, format, queue, listed, looks } = value;
	if (typeof id !== "string" || id === "") {
		throw new InvalidBotCatalogError(`bot ${index} has no id`);
	}
	if (typeof format !== "string" || format === "") {
		throw new InvalidBotCatalogError(`bot ${id} has no format`);
	}
	if (typeof queue !== "boolean" || typeof listed !== "boolean") {
		throw new InvalidBotCatalogError(`bot ${id} needs queue and listed`);
	}
	if (!isRecord(looks)) throw new InvalidBotCatalogError(`bot ${id} has no looks`);

	return {
		id,
		name: localizedName(value.name, `bot ${id}`),
		format,
		queue,
		listed,
		looks: Object.fromEntries(
			Object.entries(looks).map(([key, entry]) => [key, look(entry, `bot ${id} look ${key}`)]),
		),
	};
}

/** evolution-assets `bots/catalog.json`: `{ version: 1, bots: [...] }`. */
export function parseBotCatalog(payload: unknown): CatalogBot[] {
	if (!isRecord(payload) || !Array.isArray(payload.bots) || payload.bots.length === 0) {
		throw new InvalidBotCatalogError("it lists no bots");
	}
	const bots = payload.bots.map(bot);
	const ids = new Set(bots.map((entry) => entry.id));
	if (ids.size !== bots.length) throw new InvalidBotCatalogError("an id is repeated");

	return bots;
}
