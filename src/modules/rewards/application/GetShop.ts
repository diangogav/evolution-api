import { AssetUrlSigner } from "../../catalog";
import { CosmeticTier, CosmeticType } from "../../catalog";
import { EntitlementsGatekeeper } from "../../entitlements";
import { ShopCatalogRepository } from "../domain/ShopCatalogRepository";

export type ShopItemView = {
	id: string;
	type: CosmeticType;
	tier: CosmeticTier;
	displayName: string;
	/** Null for a DONOR piece that is shown but not sold: donating unlocks it. */
	price: number | null;
	owned: boolean;
	assets: Record<string, string>;
	assetsExpiresAt: string | null;
	/** ISO 8601: when it was added to the game, which is when it went on sale. */
	addedAt: string | null;
};

// "owned" is decided by the gatekeeper, the same gate that decides equipping: a tier
// the user already holds counts as owned, so nobody is sold what they can already use.
// Each item carries its own signed assets: an item for sale is by definition one the
// user cannot use yet, so the cosmetics asset endpoints (gated by use) would refuse it.
export class GetShop {
	constructor(
		private readonly shop: ShopCatalogRepository,
		private readonly gatekeeper: Pick<EntitlementsGatekeeper, "accessFor">,
		private readonly signer: Pick<AssetUrlSigner, "signManifest">,
	) {}

	// `withDonorOnly`: clients that know a null price also get the DONOR pieces not for sale.
	async run(userId: string, options: { withDonorOnly?: boolean } = {}): Promise<ShopItemView[]> {
		const [items, access] = await Promise.all([
			options.withDonorOnly ? this.shop.findPurchasableAndDonorOnly() : this.shop.findPurchasable(),
			this.gatekeeper.accessFor(userId),
		]);
		return Promise.all(
			items.map(async (item) => {
				const signed = await this.signer.signManifest(item.assetRef, item.assetFiles ?? undefined);
				return {
					id: item.id,
					type: item.type,
					tier: item.tier,
					displayName: item.displayName,
					price: item.essencePrice,
					owned: access.canUse(item),
					assets: signed.assets,
					assetsExpiresAt: signed.expiresAt,
					addedAt: item.createdAt?.toISOString() ?? null,
				};
			}),
		);
	}
}
