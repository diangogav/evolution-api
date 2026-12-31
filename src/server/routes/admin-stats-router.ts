import { bearer } from "@elysiajs/bearer";
import { Elysia, t } from "elysia";

import { GetActivityPulse } from "../../modules/activity-stats/application/GetActivityPulse";
import { GetActivityStats } from "../../modules/activity-stats/application/GetActivityStats";
import { GetHourlyActivity } from "../../modules/activity-stats/application/GetHourlyActivity";
import { BUCKET_LIMITS } from "../../modules/activity-stats/domain/ActivityRange";
import { DEFAULT_TIME_ZONE, HOURLY_DAYS } from "../../modules/activity-stats/domain/HourlyActivity";
import { ActivityInsightsPostgresRepository } from "../../modules/activity-stats/infrastructure/ActivityInsightsPostgresRepository";
import { ActivityStatsPostgresRepository } from "../../modules/activity-stats/infrastructure/ActivityStatsPostgresRepository";
import {
	ActivityPeriodSchema,
	ActivityPulseSchema,
	PulsePeriodSchema,
	ActivityStatsSchema,
	HourlyActivitySchema,
} from "../../modules/activity-stats/infrastructure/ActivityStatsSchemas";
import { type AdminAuthorizer, adminAuthorizer } from "../auth/AdminAuthorizer";
import { loadBotRoster } from "../composition/botRoster";
import { errorResponses, jsonOk } from "../openapi/responses";

export interface AdminStatsRouterDependencies {
	readonly authorizer: AdminAuthorizer;
	readonly getActivityStats: Pick<GetActivityStats, "run">;
	readonly getActivityPulse: Pick<GetActivityPulse, "run">;
	readonly getHourlyActivity: Pick<GetHourlyActivity, "run">;
	readonly clock: () => Date;
}

const LARGEST_CAP = Math.max(...Object.values(BUCKET_LIMITS).map((limit) => limit.max));

export function createAdminStatsRouter(deps: AdminStatsRouterDependencies) {
	return new Elysia({ prefix: "/admin/stats" })
		.use(bearer())
		.get(
			"/activity",
			({ bearer: token, query }) => {
				deps.authorizer.requireAdmin(token);
				return deps.getActivityStats.run({
					period: query.period,
					buckets: query.buckets,
					now: deps.clock(),
				});
			},
			{
				query: t.Object({
					period: ActivityPeriodSchema,
					buckets: t.Optional(
						t.Integer({
							minimum: 1,
							maximum: LARGEST_CAP,
							description: `Number of buckets, current one included. Defaults: day ${BUCKET_LIMITS.day.default}, week ${BUCKET_LIMITS.week.default}, month ${BUCKET_LIMITS.month.default}. Caps: day ${BUCKET_LIMITS.day.max}, week ${BUCKET_LIMITS.week.max}, month ${BUCKET_LIMITS.month.max}`,
						}),
					),
				}),
				detail: {
					tags: ["Activity Stats"],
					summary: "Server activity per day, week or month",
					description:
						"New users, active players, ranked and unranked matches, EvoDuel ranked and unranked matches and a per ban list breakdown, in UTC buckets. EvoDuel counts only cover matches recorded since the game server started storing each player's client.",
					security: [{ bearerAuth: [] }],
					responses: {
						200: jsonOk(ActivityStatsSchema, "Zero-filled activity buckets, oldest first", {
							period: "day",
							from: "2026-10-28T00:00:00.000Z",
							to: "2026-10-30T00:00:00.000Z",
							buckets: [
								{
									start: "2026-10-28T00:00:00.000Z",
									newUsers: 0,
									activePlayers: 0,
									rankedMatches: 0,
									unrankedMatches: 0,
									evoduelRankedMatches: 0,
									evoduelUnrankedMatches: 0,
								},
								{
									start: "2026-10-29T00:00:00.000Z",
									newUsers: 12,
									activePlayers: 140,
									rankedMatches: 210,
									unrankedMatches: 380,
									evoduelRankedMatches: 30,
									evoduelUnrankedMatches: 95,
								},
							],
							byBanList: [
								{
									start: "2026-10-29T00:00:00.000Z",
									banListName: "Edison",
									rankedMatches: 50,
									unrankedMatches: 20,
								},
							],
						}),
						...errorResponses(400, 401, 403, 422),
					},
				},
			},
		)
		.get(
			"/pulse",
			({ bearer: token, query }) => {
				deps.authorizer.requireAdmin(token);
				return deps.getActivityPulse.run({ now: deps.clock(), period: query.period ?? "day" });
			},
			{
				query: t.Object({ period: t.Optional(PulsePeriodSchema) }),
				detail: {
					tags: ["Activity Stats"],
					summary: "The current day, week or month so far against the previous one",
					description:
						"New users, active players, ranked and unranked matches, the EvoDuel share and EvoDuel matches against WindBots, from the start of the current period until now, next to the previous period cut at the same point, plus the current period's matches per ban list. Weeks start on Monday; everything is in UTC. Defaults to day.",
					security: [{ bearerAuth: [] }],
					responses: {
						200: jsonOk(ActivityPulseSchema, "Current and previous period counts"),
						...errorResponses(401, 403),
					},
				},
			},
		)
		.get(
			"/hourly",
			({ bearer: token, query }) => {
				deps.authorizer.requireAdmin(token);
				return deps.getHourlyActivity.run({
					days: query.days,
					timeZone: query.timeZone,
					now: deps.clock(),
				});
			},
			{
				query: t.Object({
					days: t.Optional(
						t.Integer({
							minimum: 1,
							maximum: HOURLY_DAYS.max,
							description: `Days back from now. Default ${HOURLY_DAYS.default}`,
						}),
					),
					timeZone: t.Optional(
						t.String({
							minLength: 1,
							maxLength: 64,
							description: `IANA time zone of the hours and weekdays. Default ${DEFAULT_TIME_ZONE}`,
						}),
					),
				}),
				detail: {
					tags: ["Activity Stats"],
					summary: "Matches per hour of the day and weekday, per ban list",
					description:
						"Ranked games (once per game, annulled excluded) and unranked matches of the last days, by local hour and ISO weekday in the given time zone, with the distinct ranked players of each hour.",
					security: [{ bearerAuth: [] }],
					responses: {
						200: jsonOk(HourlyActivitySchema, "Zero-filled hours and weekdays per ban list"),
						...errorResponses(400, 401, 403, 422),
					},
				},
			},
		);
}

const activityInsights = new ActivityInsightsPostgresRepository(loadBotRoster);

export const adminStatsRouter = createAdminStatsRouter({
	authorizer: adminAuthorizer,
	getActivityStats: new GetActivityStats(new ActivityStatsPostgresRepository()),
	getActivityPulse: new GetActivityPulse(activityInsights),
	getHourlyActivity: new GetHourlyActivity(activityInsights),
	clock: () => new Date(),
});
