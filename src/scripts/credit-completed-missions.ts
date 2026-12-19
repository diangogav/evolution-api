import { cosmeticsDataSource } from "../cosmetics-data-source";
import { CreditCompletedMissions } from "../modules/rewards/application/CreditCompletedMissions";
import { MissionPayout } from "../modules/rewards/application/MissionPayout";
import { CosmeticsTransactionRunner } from "../modules/rewards/infrastructure/CosmeticsTransactionRunner";
import { EssenceLedgerPostgresRepository } from "../modules/rewards/infrastructure/EssenceLedgerPostgresRepository";
import { MissionCatalogPostgresRepository } from "../modules/rewards/infrastructure/MissionCatalogPostgresRepository";
import { MissionClaimPostgresRepository } from "../modules/rewards/infrastructure/MissionClaimPostgresRepository";
import { UnpaidCompletionPostgresSource } from "../modules/rewards/infrastructure/UnpaidCompletionPostgresSource";

// Once, when the worker starts paying missions on completion: pays the essence missions
// already completed today and this week and never claimed. Safe to run again.
//
// Usage:
//   bun run src/scripts/credit-completed-missions.ts [--dry-run]
//
//   --dry-run   counts what would be paid and writes nothing

async function main(): Promise<void> {
	const dryRun = process.argv.slice(2).includes("--dry-run");

	await cosmeticsDataSource.initialize();
	try {
		const credit = new CreditCompletedMissions(
			new MissionCatalogPostgresRepository(),
			new UnpaidCompletionPostgresSource(),
			new MissionPayout(
				new MissionClaimPostgresRepository(),
				new EssenceLedgerPostgresRepository(),
			),
			new CosmeticsTransactionRunner(),
		);
		const result = await credit.run({ now: new Date(), dryRun });
		console.log(
			dryRun
				? `Dry run: ${result.unpaid} completed missions of ${result.players} players would pay ${result.essence} essence, daily bonuses not counted.`
				: `Paid ${result.paid} of ${result.unpaid} completed missions to ${result.players} players: ${result.essence} essence, daily bonuses included.`,
		);
	} finally {
		await cosmeticsDataSource.destroy();
	}
}

main().catch((error: unknown) => {
	console.error(error instanceof Error ? error.message : error);
	process.exit(1);
});
