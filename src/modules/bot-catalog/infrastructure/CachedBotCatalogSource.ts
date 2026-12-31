import type { BotCatalogSource, CatalogBot } from "../domain/BotCatalog";

export const BOT_CATALOG_TTL_MS = 10 * 60_000;

/**
 * Keeps the last catalog read for a while, so a page of insights does not fetch it
 * on every request. When a refresh fails, the last good catalog answers; with none
 * read yet, the failure reaches the caller: an empty roster would count every bot
 * as a guest without a sign of it.
 */
export class CachedBotCatalogSource implements BotCatalogSource {
	private cached: { readonly bots: readonly CatalogBot[]; readonly readAt: number } | null = null;
	private pending: Promise<readonly CatalogBot[]> | null = null;

	constructor(
		private readonly source: BotCatalogSource,
		private readonly now: () => number = Date.now,
		private readonly ttlMs: number = BOT_CATALOG_TTL_MS,
	) {}

	async load(): Promise<readonly CatalogBot[]> {
		if (this.cached && this.now() - this.cached.readAt < this.ttlMs) return this.cached.bots;
		this.pending ??= this.refresh().finally(() => {
			this.pending = null;
		});

		return this.pending;
	}

	private async refresh(): Promise<readonly CatalogBot[]> {
		try {
			const bots = await this.source.load();
			this.cached = { bots, readAt: this.now() };

			return bots;
		} catch (error) {
			if (this.cached) return this.cached.bots;
			throw error;
		}
	}
}
