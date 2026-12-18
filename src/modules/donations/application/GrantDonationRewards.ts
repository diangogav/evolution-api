import { type CosmeticRepository, CosmeticTier } from "../../catalog";
import {
	EntitlementSource,
	type ExtendDonorTier,
	type GrantCosmeticToUser,
} from "../../entitlements";
import type { QueryableManager } from "../../../shared/persistence/QueryableManager";

export type DonationRewards = {
	/** Donor cosmetics granted forever by this donation (those the user did not hold yet). */
	readonly cosmeticIds: string[];
	/** New end of the DONOR tier; null when the user's tier never ends. */
	readonly donorUntil: Date | null;
};

// What a donation gives: every DONOR cosmetic that exists now, forever, and days of the
// DONOR tier, which brings the donor cosmetics released while it lasts. Keeping the
// cosmetics forever means nothing is taken from a plate when the tier ends.
export class GrantDonationRewards {
	constructor(
		private readonly cosmetics: Pick<CosmeticRepository, "findAll">,
		private readonly grantCosmetic: Pick<GrantCosmeticToUser, "runForUserId">,
		private readonly extendTier: Pick<ExtendDonorTier, "run">,
	) {}

	async run(
		input: { userId: string; days: number; now: Date },
		manager?: QueryableManager,
	): Promise<DonationRewards> {
		const donorCosmetics = (await this.cosmetics.findAll()).filter(
			(cosmetic) => cosmetic.active && cosmetic.tier === CosmeticTier.DONOR,
		);
		const cosmeticIds: string[] = [];
		for (const cosmetic of donorCosmetics) {
			const grant = await this.grantCosmetic.runForUserId(
				{ cosmeticId: cosmetic.id, userId: input.userId, source: EntitlementSource.DONATION },
				manager,
			);
			if (grant.created) cosmeticIds.push(cosmetic.id);
		}
		const donorUntil = await this.extendTier.run(
			{ userId: input.userId, days: input.days, now: input.now },
			manager,
		);
		return { cosmeticIds, donorUntil };
	}
}
