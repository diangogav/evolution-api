import { LoadBotRoster } from "../../modules/bot-catalog";
import { CachedBotCatalogSource } from "../../modules/bot-catalog/infrastructure/CachedBotCatalogSource";
import { HttpBotCatalogSource } from "../../modules/bot-catalog/infrastructure/HttpBotCatalogSource";

/** One cached catalog for every router that tells bots from guests. */
export const loadBotRoster = new LoadBotRoster(
	new CachedBotCatalogSource(new HttpBotCatalogSource()),
);
