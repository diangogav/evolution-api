import { describe, expect, it } from "bun:test";

import { CosmeticTier } from "../../../../../src/modules/catalog/domain/CosmeticTier";
import { ExtendDonorTier } from "../../../../../src/modules/entitlements/application/ExtendDonorTier";
import { Entitlement } from "../../../../../src/modules/entitlements/domain/Entitlement";
import type { EntitlementRepository } from "../../../../../src/modules/entitlements/domain/EntitlementRepository";
import { EntitlementSource } from "../../../../../src/modules/entitlements/domain/EntitlementSource";
import { GrantType } from "../../../../../src/modules/entitlements/domain/GrantType";

const NOW = new Date("2026-12-18T00:00:00.000Z");
const day = (n: number) => new Date(NOW.getTime() + n * 24 * 60 * 60 * 1000);

function repo(existing: (Date | null)[]) {
	const saved: Entitlement[] = [];
	const rows = existing.map((expiresAt, i) =>
		Entitlement.from({
			id: `e${i}`,
			userId: "user-1",
			grantType: GrantType.TIER,
			grantValue: CosmeticTier.DONOR,
			source: EntitlementSource.DONATION,
			expiresAt,
		}),
	);
	const repository: EntitlementRepository = {
		findByUserId: async () => rows,
		save: async (entitlement) => {
			saved.push(entitlement);
		},
	};
	return { saved, extend: new ExtendDonorTier(repository) };
}

describe("ExtendDonorTier", () => {
	it("starts now for a new or lapsed donor", async () => {
		const { saved, extend } = repo([day(-3)]);

		expect(await extend.run({ userId: "user-1", days: 30, now: NOW })).toEqual(day(30));
		expect(saved[0]).toMatchObject({
			grantType: GrantType.TIER,
			grantValue: "DONOR",
			expiresAt: day(30),
		});
	});

	it("adds the days after the end of the tier the donor still has", async () => {
		const { extend } = repo([day(10), day(4)]);

		expect(await extend.run({ userId: "user-1", days: 30, now: NOW })).toEqual(day(40));
	});

	it("leaves a tier without an end as it is", async () => {
		const { saved, extend } = repo([null]);

		expect(await extend.run({ userId: "user-1", days: 30, now: NOW })).toBeNull();
		expect(saved).toEqual([]);
	});
});
