import { describe, expect, it } from "bun:test";

import { CosmeticTier } from "../../../../../src/modules/catalog/domain/CosmeticTier";
import { GetDonorTier } from "../../../../../src/modules/entitlements/application/GetDonorTier";
import { Entitlement } from "../../../../../src/modules/entitlements/domain/Entitlement";
import type { EntitlementRepository } from "../../../../../src/modules/entitlements/domain/EntitlementRepository";
import { EntitlementSource } from "../../../../../src/modules/entitlements/domain/EntitlementSource";
import { GrantType } from "../../../../../src/modules/entitlements/domain/GrantType";

const NOW = new Date("2026-12-21T00:00:00.000Z");
const day = (n: number) => new Date(NOW.getTime() + n * 24 * 60 * 60 * 1000);

function tierOf(grants: { type?: GrantType; value?: string; expiresAt: Date | null }[]) {
	const rows = grants.map((grant, i) =>
		Entitlement.from({
			id: `e${i}`,
			userId: "user-1",
			grantType: grant.type ?? GrantType.TIER,
			grantValue: grant.value ?? CosmeticTier.DONOR,
			source: EntitlementSource.DONATION,
			expiresAt: grant.expiresAt,
		}),
	);
	const repository: EntitlementRepository = {
		findByUserId: async () => rows,
		save: async () => undefined,
	};
	return new GetDonorTier(repository).run("user-1", NOW);
}

describe("GetDonorTier", () => {
	it("is null for a player who never gave or whose tier ended", async () => {
		expect(await tierOf([])).toBeNull();
		expect(await tierOf([{ expiresAt: day(-1) }])).toBeNull();
	});

	it("ends with the active tier that ends last", async () => {
		expect(
			await tierOf([{ expiresAt: day(-5) }, { expiresAt: day(30) }, { expiresAt: day(12) }]),
		).toEqual({
			until: day(30),
		});
	});

	it("has no end when one active tier has none", async () => {
		expect(await tierOf([{ expiresAt: day(30) }, { expiresAt: null }])).toEqual({ until: null });
	});

	it("ignores cosmetics and other tiers", async () => {
		expect(
			await tierOf([
				{ type: GrantType.COSMETIC, value: "cosmetic-1", expiresAt: null },
				{ value: CosmeticTier.REGISTERED, expiresAt: null },
			]),
		).toBeNull();
	});
});
