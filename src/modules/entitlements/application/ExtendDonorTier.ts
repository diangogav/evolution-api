import { CosmeticTier } from "../../catalog";
import type { QueryableManager } from "../../../shared/persistence/QueryableManager";
import { Entitlement } from "../domain/Entitlement";
import type { EntitlementRepository } from "../domain/EntitlementRepository";
import { EntitlementSource } from "../domain/EntitlementSource";
import { GrantType } from "../domain/GrantType";

const DAY_MS = 24 * 60 * 60 * 1000;

export type ExtendDonorTierInput = {
	readonly userId: string;
	readonly days: number;
	readonly now: Date;
};

// Adds days of the DONOR tier. They count from the end of the tier the user already has,
// so a donation made before it runs out is not lost; a lapsed or new donor starts now.
// A DONOR tier without an end needs nothing: the result is null.
export class ExtendDonorTier {
	constructor(private readonly entitlements: EntitlementRepository) {}

	async run(input: ExtendDonorTierInput, manager?: QueryableManager): Promise<Date | null> {
		const active = (await this.entitlements.findByUserId(input.userId, manager)).filter(
			(entitlement) =>
				entitlement.grantType === GrantType.TIER &&
				entitlement.grantValue === CosmeticTier.DONOR &&
				entitlement.isActiveAt(input.now),
		);
		if (active.some((entitlement) => entitlement.expiresAt === null)) return null;

		const from = Math.max(
			input.now.getTime(),
			...active.map((entitlement) => (entitlement.expiresAt as Date).getTime()),
		);
		const until = new Date(from + input.days * DAY_MS);
		await this.entitlements.save(
			Entitlement.create({
				id: crypto.randomUUID(),
				userId: input.userId,
				grantType: GrantType.TIER,
				grantValue: CosmeticTier.DONOR,
				source: EntitlementSource.DONATION,
				expiresAt: until,
			}),
			manager,
		);
		return until;
	}
}
