import type { BotCatalogSource } from "../domain/BotCatalog";
import { type BotRoster, botRoster } from "../domain/BotRoster";

export class LoadBotRoster {
	constructor(private readonly catalog: BotCatalogSource) {}

	async run(): Promise<BotRoster> {
		return botRoster(await this.catalog.load());
	}
}
