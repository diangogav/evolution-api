import { config } from "../../config";
import type { BotCatalogSource } from "../../modules/bot-catalog";
import { SyncBotLooks } from "../../modules/loadout/application/SyncBotLooks";
import type { BotLooksSource } from "../../modules/loadout/domain/BotLook";
import { BotLoadoutPostgresRepository } from "../../modules/loadout/infrastructure/BotLoadoutPostgresRepository";
import { BotLooksWorker } from "../../modules/loadout/infrastructure/BotLooksWorker";
import type { Logger } from "../../shared/logger/domain/Logger";
import { botCatalog } from "./botRoster";

/** The looks the bot catalog declares, in the shape the loadout module syncs. */
export function botLooksOf(catalog: BotCatalogSource): BotLooksSource {
	return {
		async load() {
			const bots = await catalog.load();

			return bots.flatMap((bot) =>
				Object.entries(bot.looks).map(([look, { cosmetics }]) => ({
					botName: bot.id,
					look,
					cosmetics,
				})),
			);
		},
	};
}

export function buildBotLooksWorker(logger: Logger): BotLooksWorker {
	return new BotLooksWorker(
		new SyncBotLooks(botLooksOf(botCatalog), new BotLoadoutPostgresRepository()),
		config.botLooksWorker.intervalMs,
		logger,
	);
}
