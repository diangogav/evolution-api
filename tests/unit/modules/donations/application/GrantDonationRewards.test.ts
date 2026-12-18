import { describe, expect, it } from "bun:test";

import { CosmeticTier } from "../../../../../src/modules/catalog/domain/CosmeticTier";
import { GrantDonationRewards } from "../../../../../src/modules/donations/application/GrantDonationRewards";
import { EntitlementSource } from "../../../../../src/modules/entitlements/domain/EntitlementSource";

const NOW = new Date("2026-12-18T12:00:00.000Z");
const UNTIL = new Date("2027-01-17T12:00:00.000Z");

describe("GrantDonationRewards", () => {
	it("grants every active donor cosmetic forever and extends the donor tier", async () => {
		const cosmetics = [
			{ id: "thor", tier: CosmeticTier.DONOR, active: true },
			{ id: "loki", tier: CosmeticTier.DONOR, active: true },
			{ id: "old", tier: CosmeticTier.DONOR, active: false },
			{ id: "kagura", tier: CosmeticTier.EXCLUSIVE, active: true },
		];
		const granted: { cosmeticId: string; source: EntitlementSource }[] = [];
		const rewards = new GrantDonationRewards(
			{ findAll: async () => cosmetics as never },
			{
				runForUserId: async (input) => {
					granted.push({ cosmeticId: input.cosmeticId, source: input.source });
					return { ...input, created: input.cosmeticId !== "loki" };
				},
			},
			{ run: async (input) => (input.days === 30 ? UNTIL : null) },
		);

		const result = await rewards.run({ userId: "user-1", days: 30, now: NOW });

		expect(granted).toEqual([
			{ cosmeticId: "thor", source: EntitlementSource.DONATION },
			{ cosmeticId: "loki", source: EntitlementSource.DONATION },
		]);
		expect(result).toEqual({ cosmeticIds: ["thor"], donorUntil: UNTIL });
	});
});
