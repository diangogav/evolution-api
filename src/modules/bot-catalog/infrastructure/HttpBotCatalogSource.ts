import type { BotCatalogSource, CatalogBot } from "../domain/BotCatalog";
import { parseBotCatalog } from "./parseBotCatalog";

export const BOT_CATALOG_URL =
	"https://raw.githubusercontent.com/diangogav/evolution-assets/main/bots/catalog.json";

const TIMEOUT_MS = 10_000;

export async function getBotCatalogJson(url: string): Promise<unknown> {
	const response = await fetch(url, {
		headers: { "User-Agent": "EvolutionYGO/1.0 (+https://evoduel.com)" },
		signal: AbortSignal.timeout(TIMEOUT_MS),
	});
	if (!response.ok) throw new Error(`GET ${url} answered ${response.status}`);

	return response.json();
}

export class HttpBotCatalogSource implements BotCatalogSource {
	constructor(private readonly getJson: (url: string) => Promise<unknown> = getBotCatalogJson) {}

	async load(): Promise<readonly CatalogBot[]> {
		return parseBotCatalog(await this.getJson(BOT_CATALOG_URL));
	}
}
