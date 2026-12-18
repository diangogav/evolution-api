import { describe, expect, it } from "bun:test";

import { CosmeticTier } from "../../../../../src/modules/catalog/domain/CosmeticTier";
import { CosmeticType } from "../../../../../src/modules/catalog/domain/CosmeticType";
import { GetShop } from "../../../../../src/modules/rewards/application/GetShop";
import { ShopCosmetic } from "../../../../../src/modules/rewards/domain/ShopCatalogRepository";

const items: ShopCosmetic[] = [
	{
		id: "s-1",
		type: CosmeticType.SLEEVE,
		tier: CosmeticTier.DONOR,
		displayName: "A",
		essencePrice: 800,
		assetRef: "sleeves/a/",
		assetFiles: ["render.jpg", "preview.jpg"],
		createdAt: new Date("2026-12-01T00:00:00.000Z"),
	},
	{
		id: "p-1",
		type: CosmeticType.PLAYMAT,
		tier: CosmeticTier.EXCLUSIVE,
		displayName: "B",
		essencePrice: 1500,
		assetRef: "playmats/b/",
		assetFiles: null,
		createdAt: null,
	},
];

const EXPIRES = "2026-10-27T00:00:00.000Z";
const signer = {
	signManifest: async (prefix: string, files?: readonly string[]) => ({
		assets: Object.fromEntries(
			(files ?? ["background.webp"]).map((f) => [f, `https://cdn/${prefix}${f}?sig=1`]),
		),
		expiresAt: EXPIRES,
	}),
};

describe("GetShop", () => {
	it("lists purchasable cosmetics with their price and signed previews, marking the ones the user can already use", async () => {
		const useCase = new GetShop(
			{
				findPurchasable: async () => items,
				findPurchasableAndDonorOnly: async () => [],
				findPurchasableById: async () => null,
			},
			{ accessFor: async () => ({ canUse: (c: { id: string }) => c.id === "s-1" }) } as never,
			signer,
		);

		const result = await useCase.run("user-1");

		expect(result).toEqual([
			{
				id: "s-1",
				type: CosmeticType.SLEEVE,
				tier: CosmeticTier.DONOR,
				displayName: "A",
				price: 800,
				owned: true,
				assets: {
					"render.jpg": "https://cdn/sleeves/a/render.jpg?sig=1",
					"preview.jpg": "https://cdn/sleeves/a/preview.jpg?sig=1",
				},
				assetsExpiresAt: EXPIRES,
				addedAt: "2026-12-01T00:00:00.000Z",
			},
			{
				id: "p-1",
				type: CosmeticType.PLAYMAT,
				tier: CosmeticTier.EXCLUSIVE,
				displayName: "B",
				price: 1500,
				owned: false,
				assets: { "background.webp": "https://cdn/playmats/b/background.webp?sig=1" },
				assetsExpiresAt: EXPIRES,
				addedAt: null,
			},
		]);
	});

	it("adds the DONOR pieces without a price, with a null price, only when asked", async () => {
		const donorOnly: ShopCosmetic = {
			id: "a-1",
			type: CosmeticType.AVATAR,
			tier: CosmeticTier.DONOR,
			displayName: "Thor",
			essencePrice: null,
			assetRef: "avatars/thor/",
			assetFiles: ["render.jpg", "rig.json", "rig.webp"],
			createdAt: null,
		};
		const useCase = new GetShop(
			{
				findPurchasable: async () => items,
				findPurchasableAndDonorOnly: async () => [...items, donorOnly],
				findPurchasableById: async () => null,
			},
			{ accessFor: async () => ({ canUse: () => false }) } as never,
			signer,
		);

		expect((await useCase.run("user-1")).map((item) => item.id)).toEqual(["s-1", "p-1"]);
		const withDonorOnly = await useCase.run("user-1", { withDonorOnly: true });
		expect(withDonorOnly.find((item) => item.id === "a-1")).toMatchObject({
			price: null,
			tier: CosmeticTier.DONOR,
		});
	});
});
