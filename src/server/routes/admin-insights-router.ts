import { bearer } from "@elysiajs/bearer";
import { Elysia, t } from "elysia";

import { GetAdventStats } from "../../modules/advent-stats/application/GetAdventStats";
import { AdventStatsPostgresRepository } from "../../modules/advent-stats/infrastructure/AdventStatsPostgresRepository";
import { AdventStatsSchema } from "../../modules/advent-stats/infrastructure/AdventStatsSchemas";
import { GetEconomyStats } from "../../modules/economy-stats/application/GetEconomyStats";
import { ECONOMY_DAYS } from "../../modules/economy-stats/domain/EconomyRange";
import { EconomyStatsPostgresRepository } from "../../modules/economy-stats/infrastructure/EconomyStatsPostgresRepository";
import { EconomyStatsSchema } from "../../modules/economy-stats/infrastructure/EconomyStatsSchemas";
import { type AdminAuthorizer, adminAuthorizer } from "../auth/AdminAuthorizer";
import { errorResponses, jsonOk } from "../openapi/responses";

export interface AdminInsightsRouterDependencies {
	readonly authorizer: AdminAuthorizer;
	readonly getEconomyStats: Pick<GetEconomyStats, "run">;
	readonly getAdventStats: Pick<GetAdventStats, "run">;
	readonly clock: () => Date;
}

export function createAdminInsightsRouter(deps: AdminInsightsRouterDependencies) {
	return new Elysia({ prefix: "/admin/stats" })
		.use(bearer())
		.get(
			"/economy",
			({ bearer: token, query }) => {
				deps.authorizer.requireAdmin(token);
				return deps.getEconomyStats.run({ days: query.days, now: deps.clock() });
			},
			{
				query: t.Object({
					days: t.Optional(
						t.Integer({
							minimum: 1,
							maximum: ECONOMY_DAYS.max,
							description: `Days back from now covered by the range figures. Default ${ECONOMY_DAYS.default}`,
						}),
					),
				}),
				detail: {
					tags: ["Economy Stats"],
					summary: "Essence economy: movements, balances, store sales and buyers",
					description:
						"Essence earned and spent in the range by kind and by UTC day, all-time balances and holder counts, sales of every cosmetic priced in essence, and the top buyers of the range.",
					security: [{ bearerAuth: [] }],
					responses: {
						200: jsonOk(EconomyStatsSchema, "Essence economy report", {
							from: "2026-11-07T12:00:00.000Z",
							to: "2026-12-07T12:00:00.000Z",
							range: { earned: 52000, spent: 2350, earners: 410, spenders: 6 },
							byKind: [{ kind: "achievement", earned: 50000, spent: 0, users: 400 }],
							byDay: [{ date: "2026-11-07", earned: 1700, spent: 300 }],
							balances: {
								total: 509000,
								holders: [
									{ atLeast: 200, users: 600 },
									{ atLeast: 500, users: 359 },
									{ atLeast: 1000, users: 131 },
								],
								holders500ActiveLast7Days: 115,
								holders500OnEvoduelLast30Days: 6,
							},
							store: [
								{
									cosmeticId: "6f1c2f9e-6a0b-4c4e-9d35-0f2a4a7c1e11",
									name: "Hollow Revenant",
									type: "AVATAR",
									price: 300,
									active: true,
									sales: 3,
									salesAllTime: 3,
									lastSoldAt: "2026-12-05T18:20:00.000Z",
								},
							],
							buyers: [
								{
									userId: "0b6f4c1e-2d3a-4f5b-8c7d-9e0f1a2b3c4d",
									username: "Chazz_666",
									purchases: 7,
									spent: 4750,
									balance: 1070,
									lastAt: "2026-12-06T09:00:00.000Z",
								},
							],
						}),
						...errorResponses(400, 401, 403, 422),
					},
				},
			},
		)
		.get(
			"/advent",
			({ bearer: token, query }) => {
				deps.authorizer.requireAdmin(token);
				return deps.getAdventStats.run({ calendarId: query.calendarId, now: deps.clock() });
			},
			{
				query: t.Object({
					calendarId: t.Optional(
						t.String({
							minLength: 1,
							maxLength: 64,
							description: "Calendar id. Defaults to the calendar that starts last",
						}),
					),
				}),
				detail: {
					tags: ["Advent Stats"],
					summary: "Advent calendar progress per door and per player",
					description:
						"Players, clears, recoveries, attempts and duel outcomes per door, the distribution of doors cleared, the essence the calendar paid and charged, and the leading players.",
					security: [{ bearerAuth: [] }],
					responses: {
						200: jsonOk(AdventStatsSchema, "Advent calendar report", {
							calendar: {
								id: "advent-2026",
								name: "Aldea de Adviento",
								format: "goat",
								startsAt: "2026-12-01T00:00:00.000Z",
								endsAt: "2026-12-31T00:00:00.000Z",
								recoveryPrice: 60,
								doorCount: 24,
							},
							now: "2026-12-07T12:00:00.000Z",
							openDay: 7,
							doors: [
								{
									day: 1,
									botName: "AdvFenn",
									prizeEssence: 40,
									open: true,
									players: 11,
									cleared: 10,
									recovered: 2,
									attempts: 15,
									duels: { win: 12, loss: 3, void: 0, playerVoid: 1 },
									returning: 0,
								},
							],
							players: {
								total: 22,
								clearedAny: 19,
								byDoorsCleared: [{ doors: 1, players: 10 }],
							},
							essence: { prizes: 2320, die: 1140, recoveries: 600 },
							leaders: [
								{
									userId: "0b6f4c1e-2d3a-4f5b-8c7d-9e0f1a2b3c4d",
									username: "Chazz_666",
									cleared: 7,
									attempts: 9,
									recoveries: 0,
									lastClearedAt: "2026-12-07T10:00:00.000Z",
								},
							],
						}),
						...errorResponses(401, 403, 404, 422),
					},
				},
			},
		);
}

export const adminInsightsRouter = createAdminInsightsRouter({
	authorizer: adminAuthorizer,
	getEconomyStats: new GetEconomyStats(new EconomyStatsPostgresRepository()),
	getAdventStats: new GetAdventStats(new AdventStatsPostgresRepository()),
	clock: () => new Date(),
});
