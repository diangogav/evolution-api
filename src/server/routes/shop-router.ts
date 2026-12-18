import { Elysia, t } from "elysia";

import { requireUser } from "../auth/requireUser";
import { createR2AssetUrlSigner } from "../../modules/assets/infrastructure/createR2AssetUrlSigner";
import { CosmeticPostgresRepository } from "../../modules/catalog/infrastructure/CosmeticPostgresRepository";
import { EntitlementsGatekeeper } from "../../modules/entitlements/application/EntitlementsGatekeeper";
import { GrantCosmeticToUser } from "../../modules/entitlements/application/GrantCosmeticToUser";
import { EntitlementPostgresRepository } from "../../modules/entitlements/infrastructure/EntitlementPostgresRepository";
import { UserDirectoryPostgresRepository } from "../../modules/user/infrastructure/UserDirectoryPostgresRepository";
import { GetMyEssence } from "../../modules/rewards/application/GetMyEssence";
import { GetShop } from "../../modules/rewards/application/GetShop";
import { PurchaseCosmetic } from "../../modules/rewards/application/PurchaseCosmetic";
import { CosmeticsTransactionRunner } from "../../modules/rewards/infrastructure/CosmeticsTransactionRunner";
import { EssenceLedgerPostgresRepository } from "../../modules/rewards/infrastructure/EssenceLedgerPostgresRepository";
import { ShopCatalogPostgresRepository } from "../../modules/rewards/infrastructure/ShopCatalogPostgresRepository";
import {
	EssenceBalanceSchema,
	ShopItemSchema,
} from "../../modules/rewards/infrastructure/ShopSchemas";
import { errorResponses, jsonOk } from "../openapi/responses";

const ledger = new EssenceLedgerPostgresRepository();
const entitlements = new EntitlementPostgresRepository();
const gatekeeper = new EntitlementsGatekeeper(entitlements);
const shopCatalog = new ShopCatalogPostgresRepository();
const grantCosmetic = new GrantCosmeticToUser(
	new CosmeticPostgresRepository(),
	entitlements,
	new UserDirectoryPostgresRepository(),
);

const getMyEssence = new GetMyEssence(ledger);
const getShop = new GetShop(shopCatalog, gatekeeper, createR2AssetUrlSigner());
const purchaseCosmetic = new PurchaseCosmetic(
	shopCatalog,
	ledger,
	gatekeeper,
	grantCosmetic,
	new CosmeticsTransactionRunner(),
);

export const essenceRouter = new Elysia({ prefix: "/me/essence" }).guard({}, (app) =>
	app.use(requireUser).get("/", ({ userId }) => getMyEssence.run(userId), {
		detail: {
			tags: ["Rewards"],
			summary: "Get my essence balance",
			description: "Returns the authenticated user's essence balance.",
			security: [{ bearerAuth: [] }],
			responses: {
				200: jsonOk(EssenceBalanceSchema, "Current balance", { balance: 120 }),
				...errorResponses(401, 403),
			},
		},
	}),
);

const shopItemExample = {
	id: "4244bc19-0f5c-4e13-b260-137fd178ff2d",
	type: "SLEEVE",
	tier: "DONOR",
	displayName: "Golden sleeve",
	price: 800,
	owned: false,
	assets: {
		"render.jpg": "https://assets.evolutionygo.com/sleeves/golden/render.jpg?sig=...",
		"preview.jpg": "https://assets.evolutionygo.com/sleeves/golden/preview.jpg?sig=...",
	},
	assetsExpiresAt: "2026-09-25T18:30:00.000Z",
};

export const shopRouter = new Elysia({ prefix: "/shop" }).guard({}, (app) =>
	app
		.use(requireUser)
		.get(
			"/",
			({ userId, query }) => getShop.run(userId, { withDonorOnly: query.withDonorOnly === "true" }),
			{
				query: t.Object({
					withDonorOnly: t.Optional(
						t.String({
							description:
								'"true" also lists the active DONOR cosmetics without a price (price null): what donating unlocks',
						}),
					),
				}),
				detail: {
					tags: ["Rewards"],
					summary: "List the shop",
					description:
						"Active cosmetics that can be bought with essence, with their price and whether the authenticated user can already use them, and signed URLs of their files for previews.",
					security: [{ bearerAuth: [] }],
					responses: {
						200: jsonOk(t.Array(ShopItemSchema), "Shop items", [shopItemExample]),
						...errorResponses(401, 403),
					},
				},
			},
		)
		.post(
			"/:cosmeticId/purchase",
			async ({ userId, params }) =>
				purchaseCosmetic.run({
					userId,
					cosmeticId: params.cosmeticId,
				}),
			{
				params: t.Object({ cosmeticId: t.String() }),
				detail: {
					tags: ["Rewards"],
					summary: "Buy a cosmetic with essence",
					description:
						"Debits the price from the user's essence and grants the cosmetic as a PURCHASE entitlement, atomically. A cosmetic the user can already use is refused.",
					security: [{ bearerAuth: [] }],
					responses: {
						200: jsonOk(EssenceBalanceSchema, "Balance after the purchase", { balance: 200 }),
						...errorResponses(401, 402, 403, 404, 409),
					},
				},
			},
		),
);
