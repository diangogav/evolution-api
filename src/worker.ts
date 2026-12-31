import { config } from "./config";
import { cosmeticsDataSource } from "./cosmetics-data-source";
import { PostgresTypeORM } from "./evolution-types/src/PostgresTypeORM";
import { buildCommunityDecksWorker } from "./modules/community-decks/infrastructure/buildCommunityDecks";
import { buildBotLooksWorker } from "./server/composition/buildBotLooks";
import { buildEventRunWorker } from "./server/composition/buildEventRun";
import { buildLightningWorker } from "./server/composition/buildLightning";
import { buildRewardsWorker } from "./modules/rewards/infrastructure/buildRewardsWorker";
import { Pino } from "./shared/logger/infrastructure/Pino";

// Standalone workers: `bun run src/worker.ts`. Same code the API runs in-process when
// REWARDS_WORKER_ENABLED / EVENT_RUN_WORKER_ENABLED are true; use this to drain a backlog
// without the HTTP server. The community decks sync calls a third-party site, and the
// lightning worker issues duel reservations, so each joins only when its own flag
// (COMMUNITY_DECKS_WORKER_ENABLED, LIGHTNING_WORKER_ENABLED) is true. Only one instance of
// each worker makes progress at a time: the others skip ticks on that worker's lock.
const logger = new Pino();

void (async () => {
	await new PostgresTypeORM().connect();
	await cosmeticsDataSource.initialize();
	const workers = [
		buildRewardsWorker(logger),
		buildEventRunWorker(logger),
		...(config.communityDecksWorker.enabled ? [buildCommunityDecksWorker(logger)] : []),
		...(config.lightningWorker.enabled ? [buildLightningWorker(logger)] : []),
		...(config.botLooksWorker.enabled ? [buildBotLooksWorker(logger)] : []),
	];
	for (const worker of workers) worker.start();
	const shutdown = () => {
		for (const worker of workers) worker.stop();
		process.exit(0);
	};
	process.on("SIGINT", shutdown);
	process.on("SIGTERM", shutdown);
})();
