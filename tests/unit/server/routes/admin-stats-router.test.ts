import { describe, expect, it } from "bun:test";
import { Elysia } from "elysia";

import type {
	GetActivityPulse,
	GetActivityPulseInput,
	GetActivityPulseResult,
} from "../../../../src/modules/activity-stats/application/GetActivityPulse";
import type {
	GetActivityStats,
	GetActivityStatsInput,
	GetActivityStatsResult,
} from "../../../../src/modules/activity-stats/application/GetActivityStats";
import type {
	GetHourlyActivity,
	GetHourlyActivityInput,
	GetHourlyActivityResult,
} from "../../../../src/modules/activity-stats/application/GetHourlyActivity";
import { createAdminStatsRouter } from "../../../../src/server/routes/admin-stats-router";
import { mapDomainErrorStatus } from "../../../../src/server/server";
import { AuthenticationError } from "../../../../src/shared/errors/AuthenticationError";
import { ForbiddenError } from "../../../../src/shared/errors/ForbiddenError";

const RESULT: GetActivityStatsResult = {
	period: "week",
	from: "2026-10-26T00:00:00.000Z",
	to: "2026-11-02T00:00:00.000Z",
	buckets: [
		{
			start: "2026-10-26T00:00:00.000Z",
			newUsers: 1,
			activePlayers: 2,
			rankedMatches: 3,
			unrankedMatches: 4,
			evoduelRankedMatches: 1,
			evoduelUnrankedMatches: 2,
		},
	],
	byBanList: [],
};

const NOW = new Date("2026-10-29T12:00:00.000Z");

const PULSE_DAY = {
	newUsers: 1,
	activePlayers: 2,
	rankedMatches: 3,
	unrankedMatches: 4,
	evoduelRankedMatches: 1,
	evoduelUnrankedMatches: 2,
	evoduelUnrankedVsBots: 1,
};

const PULSE: GetActivityPulseResult = {
	now: NOW.toISOString(),
	period: "day",
	current: { start: "2026-10-29T00:00:00.000Z", end: NOW.toISOString(), ...PULSE_DAY },
	previous: { start: "2026-10-28T00:00:00.000Z", end: "2026-10-28T12:00:00.000Z", ...PULSE_DAY },
	byBanList: [{ banListName: "Edison", rankedMatches: 3, unrankedMatches: 4 }],
};

const HOURLY: GetHourlyActivityResult = {
	from: "2026-09-29T12:00:00.000Z",
	to: NOW.toISOString(),
	timeZone: "America/Caracas",
	banLists: [],
};

function buildApp() {
	const calls: GetActivityStatsInput[] = [];
	const pulseCalls: GetActivityPulseInput[] = [];
	const hourlyCalls: GetHourlyActivityInput[] = [];
	const getActivityStats = {
		run: async (input: GetActivityStatsInput) => {
			calls.push(input);
			return RESULT;
		},
	} as unknown as GetActivityStats;
	const app = new Elysia().onError(mapDomainErrorStatus).use(
		createAdminStatsRouter({
			authorizer: {
				requireAdmin: (token) => {
					if (!token) throw new AuthenticationError("missing");
					if (token !== "admin-token") throw new ForbiddenError("admin required");
					return { userId: "admin-1" };
				},
			},
			getActivityStats,
			getActivityPulse: {
				run: async (input: GetActivityPulseInput) => {
					pulseCalls.push(input);
					return PULSE;
				},
			} as unknown as GetActivityPulse,
			getHourlyActivity: {
				run: async (input: GetHourlyActivityInput) => {
					hourlyCalls.push(input);
					return HOURLY;
				},
			} as unknown as GetHourlyActivity,
			clock: () => NOW,
		}),
	);
	return { app, calls, pulseCalls, hourlyCalls };
}

function get(query: string, token?: string) {
	return new Request(`http://localhost/admin/stats/activity${query}`, {
		headers: token ? { Authorization: `Bearer ${token}` } : {},
	});
}

describe("admin activity stats route", () => {
	it("answers 401 without a token and 403 for a non-admin", async () => {
		const { app, calls } = buildApp();

		expect((await app.handle(get("?period=day"))).status).toBe(401);
		expect((await app.handle(get("?period=day", "user-token"))).status).toBe(403);
		expect(calls).toHaveLength(0);
	});

	it("answers the report to an admin, passing period, bucket count and the clock", async () => {
		const { app, calls } = buildApp();

		const response = await app.handle(get("?period=week&buckets=4", "admin-token"));

		expect(response.status).toBe(200);
		expect(await response.json()).toEqual(RESULT);
		expect(calls).toEqual([{ period: "week", buckets: 4, now: NOW }]);
	});

	it("leaves the bucket count to the use case default when omitted", async () => {
		const { app, calls } = buildApp();

		const response = await app.handle(get("?period=month", "admin-token"));

		expect(response.status).toBe(200);
		expect(calls).toEqual([{ period: "month", buckets: undefined, now: NOW }]);
	});

	it("rejects a missing or unknown period and a non-integer bucket count", async () => {
		const { app, calls } = buildApp();

		expect((await app.handle(get("", "admin-token"))).status).toBe(422);
		expect((await app.handle(get("?period=year", "admin-token"))).status).toBe(422);
		expect((await app.handle(get("?period=day&buckets=abc", "admin-token"))).status).toBe(422);
		expect((await app.handle(get("?period=day&buckets=0", "admin-token"))).status).toBe(422);
		expect(calls).toHaveLength(0);
	});
});

function getPath(path: string, token?: string) {
	return new Request(`http://localhost/admin/stats${path}`, {
		headers: token ? { Authorization: `Bearer ${token}` } : {},
	});
}

describe("admin pulse route", () => {
	it("answers the pulse to an admin only, with the clock", async () => {
		const { app, pulseCalls } = buildApp();

		expect((await app.handle(getPath("/pulse"))).status).toBe(401);
		expect((await app.handle(getPath("/pulse", "user-token"))).status).toBe(403);
		const response = await app.handle(getPath("/pulse", "admin-token"));

		expect(response.status).toBe(200);
		expect(await response.json()).toEqual(PULSE);
		expect(pulseCalls).toEqual([{ now: NOW, period: "day" }]);
	});

	it("passes the requested period and rejects an unknown one", async () => {
		const { app, pulseCalls } = buildApp();

		expect((await app.handle(getPath("/pulse?period=month", "admin-token"))).status).toBe(200);
		expect((await app.handle(getPath("/pulse?period=year", "admin-token"))).status).toBe(422);
		expect(pulseCalls).toEqual([{ now: NOW, period: "month" }]);
	});
});

describe("admin hourly route", () => {
	it("passes days and time zone to the use case", async () => {
		const { app, hourlyCalls } = buildApp();

		const response = await app.handle(
			getPath("/hourly?days=7&timeZone=America%2FCaracas", "admin-token"),
		);

		expect(response.status).toBe(200);
		expect(await response.json()).toEqual(HOURLY);
		expect(hourlyCalls).toEqual([{ days: 7, timeZone: "America/Caracas", now: NOW }]);
	});

	it("leaves both to the use case defaults and rejects days out of range", async () => {
		const { app, hourlyCalls } = buildApp();

		expect((await app.handle(getPath("/hourly", "admin-token"))).status).toBe(200);
		expect((await app.handle(getPath("/hourly?days=91", "admin-token"))).status).toBe(422);
		expect((await app.handle(getPath("/hourly", "user-token"))).status).toBe(403);
		expect(hourlyCalls).toEqual([{ days: undefined, timeZone: undefined, now: NOW }]);
	});
});
