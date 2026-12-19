import { config } from "../../../config";
import { Logger } from "../../../shared/logger/domain/Logger";
import { MissionPayout } from "../application/MissionPayout";
import { ProcessRewardsTick } from "../application/ProcessRewardsTick";
import { CosmeticsUnitOfWork } from "./CosmeticsUnitOfWork";
import { EssenceLedgerPostgresRepository } from "./EssenceLedgerPostgresRepository";
import { MissionCatalogPostgresRepository } from "./MissionCatalogPostgresRepository";
import { MissionClaimPostgresRepository } from "./MissionClaimPostgresRepository";
import { RankedMatchSource } from "./RankedMatchSource";
import { RewardsProjectionPostgresRepository } from "./RewardsProjectionPostgresRepository";
import { RewardsWorker } from "./RewardsWorker";
import { UnrankedMatchSource } from "./UnrankedMatchSource";
import { UserAchievementSource } from "./UserAchievementSource";

// Composition root for the worker, shared by the API process and the standalone entrypoint.
export function buildRewardsWorker(logger: Logger): RewardsWorker {
	const ledger = new EssenceLedgerPostgresRepository();
	const tick = new ProcessRewardsTick(
		[new RankedMatchSource(), new UnrankedMatchSource()],
		new RewardsProjectionPostgresRepository(),
		new MissionCatalogPostgresRepository(),
		new CosmeticsUnitOfWork(),
		{ batchSize: config.rewardsWorker.batchSize, lagMs: config.rewardsWorker.lagMs },
		{
			sources: [new UserAchievementSource()],
			ledger,
			windowMs: config.rewardsWorker.achievementWindowHours * 3_600_000,
		},
		new MissionPayout(new MissionClaimPostgresRepository(), ledger),
	);
	return new RewardsWorker(tick, config.rewardsWorker.intervalMs, logger);
}
