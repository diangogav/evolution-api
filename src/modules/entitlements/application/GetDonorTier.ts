import { CosmeticTier } from "../../catalog";
import type { EntitlementRepository } from "../domain/EntitlementRepository";
import { GrantType } from "../domain/GrantType";

/** Until when a player is a donor; `until` is null for a tier without an end. */
export type DonorTier = { until: Date | null };

// The player's own donor tier, for the player to see. Several donations leave several
// overlapping tiers: the one that ends last decides.
export class GetDonorTier {
	constructor(private readonly entitlements: EntitlementRepository) {}

	async run(userId: string, at: Date = new Date()): Promise<DonorTier | null> {
		const active = (await this.entitlements.findByUserId(userId)).filter(
			(entitlement) =>
				entitlement.grantType === GrantType.TIER &&
				entitlement.grantValue === CosmeticTier.DONOR &&
				entitlement.isActiveAt(at),
		);
		if (active.length === 0) return null;
		if (active.some((entitlement) => entitlement.expiresAt === null)) return { until: null };
		const end = Math.max(...active.map((entitlement) => (entitlement.expiresAt as Date).getTime()));
		return { until: new Date(end) };
	}
}
