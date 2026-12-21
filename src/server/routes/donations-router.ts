import { Elysia } from "elysia";

import { config } from "../../config";
import { CosmeticPostgresRepository } from "../../modules/catalog/infrastructure/CosmeticPostgresRepository";
import { GetMyDonorCode } from "../../modules/donations/application/GetMyDonorCode";
import { GrantDonationRewards } from "../../modules/donations/application/GrantDonationRewards";
import { ReceiveKofiDonation } from "../../modules/donations/application/ReceiveKofiDonation";
import {
	DonorCodeSchema,
	KofiWebhookBodySchema,
	KofiWebhookResultSchema,
} from "../../modules/donations/infrastructure/DonationSchemas";
import { DonorCodePostgresRepository } from "../../modules/donations/infrastructure/DonorCodePostgresRepository";
import { KofiDonationPostgresRepository } from "../../modules/donations/infrastructure/KofiDonationPostgresRepository";
import { ExtendDonorTier } from "../../modules/entitlements/application/ExtendDonorTier";
import { GetDonorTier } from "../../modules/entitlements/application/GetDonorTier";
import { GrantCosmeticToUser } from "../../modules/entitlements/application/GrantCosmeticToUser";
import { EntitlementPostgresRepository } from "../../modules/entitlements/infrastructure/EntitlementPostgresRepository";
import { CosmeticsTransactionRunner } from "../../modules/rewards/infrastructure/CosmeticsTransactionRunner";
import { UserDirectoryPostgresRepository } from "../../modules/user/infrastructure/UserDirectoryPostgresRepository";
import { requireUser } from "../auth/requireUser";
import { errorResponses, jsonOk } from "../openapi/responses";

const codes = new DonorCodePostgresRepository();
const cosmetics = new CosmeticPostgresRepository();
const entitlements = new EntitlementPostgresRepository();
const rewards = new GrantDonationRewards(
	cosmetics,
	new GrantCosmeticToUser(cosmetics, entitlements, new UserDirectoryPostgresRepository()),
	new ExtendDonorTier(entitlements),
);
const getMyDonorCode = new GetMyDonorCode(codes);
const getDonorTier = new GetDonorTier(entitlements);
const receiveKofiDonation = config.kofi.verificationToken
	? new ReceiveKofiDonation(
			config.kofi.verificationToken,
			new KofiDonationPostgresRepository(),
			codes,
			rewards,
			new CosmeticsTransactionRunner(),
		)
	: null;

export const donationsRouter = new Elysia()
	.guard({}, (app) =>
		app.use(requireUser).get(
			"/me/donor-code",
			async ({ userId }) => {
				const [{ code }, tier] = await Promise.all([
					getMyDonorCode.run(userId),
					getDonorTier.run(userId),
				]);
				return { code, donor: tier && { until: tier.until?.toISOString() ?? null } };
			},
			{
				detail: {
					tags: ["Donations"],
					summary: "Get my donor code",
					description:
						"The code the player pastes in the Ko-fi message so the donation reaches their account, made on first read, and until when the player's donor benefits last.",
					security: [{ bearerAuth: [] }],
					responses: {
						200: jsonOk(DonorCodeSchema, "Donor code", {
							code: "EVO-7K2M",
							donor: { until: "2027-01-18T01:05:43.462Z" },
						}),
						...errorResponses(401, 403),
					},
				},
			},
		),
	)
	.post(
		"/webhooks/kofi",
		async ({ body, set }) => {
			// Without the token the webhook is off: nothing can prove a call comes from Ko-fi.
			if (!receiveKofiDonation) {
				set.status = 503;
				return { status: "ignored" as const };
			}
			return receiveKofiDonation.run({ data: body.data, now: new Date() });
		},
		{
			body: KofiWebhookBodySchema,
			detail: {
				tags: ["Donations"],
				summary: "Receive a Ko-fi payment",
				description:
					"Ko-fi's webhook (a form with a `data` JSON field). Checked with the Ko-fi verification token and stored once per transaction. A donation whose message holds a known donor code gives that player every donor cosmetic that exists now, forever, and 30 days of the DONOR tier per 5 USD.",
				responses: {
					200: jsonOk(KofiWebhookResultSchema, "What was done with the payment", {
						status: "matched",
					}),
					...errorResponses(400, 403),
				},
			},
		},
	);
