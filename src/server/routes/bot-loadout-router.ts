import { Elysia, t } from "elysia";

import { createR2AssetUrlSigner } from "../../modules/assets/infrastructure/createR2AssetUrlSigner";
import { CosmeticPostgresRepository } from "../../modules/catalog/infrastructure/CosmeticPostgresRepository";
import { GetBotLoadout } from "../../modules/loadout/application/GetBotLoadout";
import { GetMyLoadout } from "../../modules/loadout/application/GetMyLoadout";
import { BOT_LOOK_PATTERN } from "../../modules/loadout/domain/BotLook";
import { BotLoadoutPostgresRepository } from "../../modules/loadout/infrastructure/BotLoadoutPostgresRepository";
import { LoadoutSchema } from "../../modules/loadout/infrastructure/LoadoutSchemas";
import { LoadoutPostgresRepository } from "../../modules/loadout/infrastructure/LoadoutPostgresRepository";
import { errorResponses, jsonOk } from "../openapi/responses";
import { preventSignedAssetResponseCaching } from "./signed-asset-response";

const signedSlots = new GetMyLoadout(
	new LoadoutPostgresRepository(),
	new CosmeticPostgresRepository(),
	createR2AssetUrlSigner(),
);
const getBotLoadout = new GetBotLoadout(new BotLoadoutPostgresRepository(), signedSlots);

export const botLoadoutRouter = new Elysia().get(
	"/bots/:botName/loadout",
	({ params, query, set }) => {
		preventSignedAssetResponseCaching(set);
		return getBotLoadout.run(params.botName, query.look);
	},
	{
		params: t.Object({ botName: t.String({ minLength: 1, maxLength: 64 }) }),
		query: t.Object({
			look: t.Optional(
				t.String({
					maxLength: 64,
					pattern: BOT_LOOK_PATTERN,
					description:
						"The look to read, as the bot catalog names it (`advent-2026`). Left out, the bot's `default` look answers.",
				}),
			),
		}),
		detail: {
			tags: ["Cosmetics"],
			summary: "Get a look of a WindBot bot by its id",
			description:
				"Public, read-only loadout of a WindBot bot addressed by its id in the bot catalog, with signed asset URLs. Same shape as a user's public loadout. `look` picks one of the bot's named looks; without it the `default` look answers. An unknown bot or look, or one with nothing equipped, answers an empty array (client falls back to the standard look).",
			responses: {
				200: jsonOk(LoadoutSchema, "Loadout retrieved successfully", [
					{
						cosmeticType: "PLAYMAT",
						cosmeticId: "cosmetic-1",
						assets: {
							"render.jpg":
								"https://assets.evolutionygo.com/playmats/halloween-graveyard/render.jpg?sig=...",
						},
						assetsExpiresAt: "2026-10-28T18:30:00.000Z",
					},
				]),
				...errorResponses(422),
			},
		},
	},
);
