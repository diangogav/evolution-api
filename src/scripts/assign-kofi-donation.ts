import { cosmeticsDataSource } from "../cosmetics-data-source";
import { CosmeticPostgresRepository } from "../modules/catalog/infrastructure/CosmeticPostgresRepository";
import { AssignKofiDonation } from "../modules/donations/application/AssignKofiDonation";
import { GrantDonationRewards } from "../modules/donations/application/GrantDonationRewards";
import { KofiDonationPostgresRepository } from "../modules/donations/infrastructure/KofiDonationPostgresRepository";
import { ExtendDonorTier } from "../modules/entitlements/application/ExtendDonorTier";
import { GrantCosmeticToUser } from "../modules/entitlements/application/GrantCosmeticToUser";
import { EntitlementPostgresRepository } from "../modules/entitlements/infrastructure/EntitlementPostgresRepository";
import { CosmeticsTransactionRunner } from "../modules/rewards/infrastructure/CosmeticsTransactionRunner";
import { UserDirectoryPostgresRepository } from "../modules/user/infrastructure/UserDirectoryPostgresRepository";

// Gives a Ko-fi donation that matched no player (no donor code in the message, an unknown
// code, or a currency other than USD) to the player a person found for it. Same rewards
// as a matched donation: every donor cosmetic that exists now, forever, plus DONOR days.
// A donation is rewarded once.
//
// Usage:
//   bun run src/scripts/assign-kofi-donation.ts <kofiTransactionId> <userId> [days]
//
//   days   DONOR days to give; needed only when the amount is not in USD
//          (otherwise 30 per 5 USD, as the webhook does)

const USAGE =
	"Usage: bun run src/scripts/assign-kofi-donation.ts <kofiTransactionId> <userId> [days]";

async function main(): Promise<void> {
	const [transactionId, userId, daysArg] = process.argv.slice(2);
	if (!transactionId || !userId) throw new Error(USAGE);
	const days = daysArg === undefined ? undefined : Number(daysArg);
	if (days !== undefined && (!Number.isInteger(days) || days <= 0)) {
		throw new Error(`days must be a positive whole number. ${USAGE}`);
	}

	await cosmeticsDataSource.initialize();
	try {
		const cosmetics = new CosmeticPostgresRepository();
		const entitlements = new EntitlementPostgresRepository();
		const assign = new AssignKofiDonation(
			new KofiDonationPostgresRepository(),
			new GrantDonationRewards(
				cosmetics,
				new GrantCosmeticToUser(cosmetics, entitlements, new UserDirectoryPostgresRepository()),
				new ExtendDonorTier(entitlements),
			),
			new CosmeticsTransactionRunner(),
		);
		const rewards = await assign.run({
			transactionId,
			userId,
			now: new Date(),
			...(days === undefined ? {} : { days }),
		});
		console.log(
			`Donation ${transactionId} → user ${userId}: ${rewards.cosmeticIds.length} donor cosmetics granted, DONOR until ${rewards.donorUntil?.toISOString() ?? "no end"}.`,
		);
	} finally {
		await cosmeticsDataSource.destroy();
	}
}

main().catch((error: unknown) => {
	console.error(error instanceof Error ? error.message : error);
	process.exit(1);
});
