import { AssetUrlSigner } from "../domain/AssetUrlSigner";
import type { CosmeticAccessPolicy } from "../domain/CosmeticAccessPolicy";
import { CosmeticRepository } from "../domain/CosmeticRepository";
import { CosmeticTier } from "../domain/CosmeticTier";
import { CosmeticType } from "../domain/CosmeticType";

export interface CatalogCosmetic {
	id: string;
	type: CosmeticType;
	tier: CosmeticTier;
	displayName: string;
	assets: Record<string, string>;
	assetsExpiresAt: string | null;
	/** ISO 8601: when it was added to the game. */
	addedAt: string | null;
	/** ISO 8601: when the user was given it, or else when it was added to the game. */
	obtainedAt: string | null;
}

export interface CatalogFilters {
	type?: CosmeticType;
	tier?: CosmeticTier;
}

export class GetCosmeticsCatalog {
	constructor(
		private readonly repository: CosmeticRepository,
		private readonly signer: AssetUrlSigner,
		private readonly gatekeeper: CosmeticAccessPolicy,
	) {}

	async run(filters: CatalogFilters = {}, userId?: string | null): Promise<CatalogCosmetic[]> {
		const cosmetics = await this.repository.findAll();

		// Resolve access once — O(1) repo fetch regardless of catalog size (RFC §8).
		const access = await this.gatekeeper.accessFor(userId ?? null);

		const visible = cosmetics.filter(
			(cosmetic) =>
				cosmetic.active &&
				access.canUse(cosmetic) &&
				(filters.type === undefined || cosmetic.type === filters.type) &&
				(filters.tier === undefined || cosmetic.tier === filters.tier),
		);

		return Promise.all(
			visible.map(async (cosmetic) => {
				const signedManifest = await this.signer.signManifest(
					cosmetic.assetRef,
					cosmetic.assetFiles ?? undefined,
				);
				const addedAt = cosmetic.createdAt?.toISOString() ?? null;
				return {
					id: cosmetic.id,
					type: cosmetic.type,
					tier: cosmetic.tier,
					displayName: cosmetic.displayName,
					assets: signedManifest.assets,
					assetsExpiresAt: signedManifest.expiresAt,
					addedAt,
					obtainedAt: access.grantedAt?.(cosmetic.id)?.toISOString() ?? addedAt,
				};
			}),
		);
	}
}
