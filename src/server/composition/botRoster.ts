import { LoadBotRoster } from "../../modules/bot-catalog";
import { CachedBotCatalogSource } from "../../modules/bot-catalog/infrastructure/CachedBotCatalogSource";
import { HttpBotCatalogSource } from "../../modules/bot-catalog/infrastructure/HttpBotCatalogSource";

/** One cached catalog for everything in this process that reads the duel bots. */
export const botCatalog = new CachedBotCatalogSource(new HttpBotCatalogSource());

/** For every router that tells bots from guests. */
export const loadBotRoster = new LoadBotRoster(botCatalog);
