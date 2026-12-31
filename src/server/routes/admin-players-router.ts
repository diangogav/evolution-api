import { bearer } from "@elysiajs/bearer";
import { Elysia, t } from "elysia";

import { config } from "../../config";
import { GetAccountProfile } from "../../modules/player-insights/application/GetAccountProfile";
import { GetUnregisteredProfile } from "../../modules/player-insights/application/GetUnregisteredProfile";
import { SearchPlayers } from "../../modules/player-insights/application/SearchPlayers";
import { PROFILE_DAYS } from "../../modules/player-insights/domain/PlayerProfile";
import { SEARCH_QUERY_LENGTH } from "../../modules/player-insights/domain/PlayerSearch";
import { PlayerInsightsPostgresRepository } from "../../modules/player-insights/infrastructure/PlayerInsightsPostgresRepository";
import {
	PlayerProfileSchema,
	PlayerSearchSchema,
} from "../../modules/player-insights/infrastructure/PlayerInsightsSchemas";
import { type AdminAuthorizer, adminAuthorizer } from "../auth/AdminAuthorizer";
import { loadBotRoster } from "../composition/botRoster";
import { errorResponses, jsonOk } from "../openapi/responses";

export interface AdminPlayersRouterDependencies {
	readonly authorizer: AdminAuthorizer;
	readonly searchPlayers: Pick<SearchPlayers, "run">;
	readonly getAccountProfile: Pick<GetAccountProfile, "run">;
	readonly getUnregisteredProfile: Pick<GetUnregisteredProfile, "run">;
	readonly clock: () => Date;
}

const daysQuery = t.Optional(
	t.Integer({
		minimum: 1,
		maximum: PROFILE_DAYS.max,
		description: `Days back from now. Default ${PROFILE_DAYS.default}`,
	}),
);

export function createAdminPlayersRouter(deps: AdminPlayersRouterDependencies) {
	return new Elysia({ prefix: "/admin/players" })
		.use(bearer())
		.get(
			"/search",
			({ bearer: token, query }) => {
				deps.authorizer.requireAdmin(token);
				return deps.searchPlayers.run({ q: query.q, now: deps.clock() });
			},
			{
				query: t.Object({
					q: t.String({
						minLength: SEARCH_QUERY_LENGTH.min,
						maxLength: 200,
						description: `Part of a name, ${SEARCH_QUERY_LENGTH.min} to ${SEARCH_QUERY_LENGTH.max} characters once trimmed, case-insensitive`,
					}),
				}),
				detail: {
					tags: ["Player Insights"],
					summary: "Find players by name",
					description:
						"Accounts whose current or former name contains the text, banned ones included, and names without account seen in unranked matches of the last 30 days.",
					security: [{ bearerAuth: [] }],
					responses: {
						200: jsonOk(PlayerSearchSchema, "Matching accounts and names without account"),
						...errorResponses(400, 401, 403, 422),
					},
				},
			},
		)
		.get(
			"/account/:id",
			({ bearer: token, params, query }) => {
				deps.authorizer.requireAdmin(token);
				return deps.getAccountProfile.run({ id: params.id, days: query.days, now: deps.clock() });
			},
			{
				params: t.Object({ id: t.String({ minLength: 1, maxLength: 64 }) }),
				query: t.Object({ days: daysQuery }),
				detail: {
					tags: ["Player Insights"],
					summary: "Activity of an account",
					description:
						"The account's sign-in clients and former names, its ranked and unranked matches of the last days by day, format and client, its top rivals and latest matches, and accounts with similar names.",
					security: [{ bearerAuth: [] }],
					responses: {
						200: jsonOk(PlayerProfileSchema, "The account's profile"),
						...errorResponses(400, 401, 403, 404, 422),
					},
				},
			},
		)
		.get(
			"/unregistered",
			({ bearer: token, query }) => {
				deps.authorizer.requireAdmin(token);
				return deps.getUnregisteredProfile.run({
					name: query.name,
					days: query.days,
					now: deps.clock(),
				});
			},
			{
				query: t.Object({
					name: t.String({
						minLength: 1,
						maxLength: 64,
						description: "Exact name shown in unranked matches",
					}),
					days: daysQuery,
				}),
				detail: {
					tags: ["Player Insights"],
					summary: "Activity of a name without account",
					description:
						"Unranked matches played under the name on a side without registered ids (guests and classic clients that did not sign in). Anyone can take a free name, so this is what was played under it, not proof of one person.",
					security: [{ bearerAuth: [] }],
					responses: {
						200: jsonOk(PlayerProfileSchema, "The name's profile, with account null"),
						...errorResponses(400, 401, 403, 404, 422),
					},
				},
			},
		);
}

const repository = new PlayerInsightsPostgresRepository();

export const adminPlayersRouter = createAdminPlayersRouter({
	authorizer: adminAuthorizer,
	searchPlayers: new SearchPlayers(repository, config.verifiedAccount.cutoff, loadBotRoster),
	getAccountProfile: new GetAccountProfile(repository, loadBotRoster),
	getUnregisteredProfile: new GetUnregisteredProfile(repository, loadBotRoster),
	clock: () => new Date(),
});
