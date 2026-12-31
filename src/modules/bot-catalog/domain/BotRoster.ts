import type { CatalogBot } from "./BotCatalog";

/**
 * Every name a duel bot can carry in a match row. Bots have no user id, so a row
 * only tells them apart from guests by name.
 */
export interface BotRoster {
	readonly names: readonly string[];
	has(name: string): boolean;
}

/**
 * A bot plays under its `name.en`, or under the name of one of its looks; the rows
 * written before the catalog carry its `id`. All of them stay bot names.
 */
export function botRoster(bots: readonly CatalogBot[]): BotRoster {
	const names = new Set<string>();
	for (const bot of bots) {
		names.add(bot.id);
		names.add(bot.name.en);
		for (const look of Object.values(bot.looks)) {
			if (look.name) names.add(look.name.en);
		}
	}

	return { names: [...names], has: (name) => names.has(name) };
}
