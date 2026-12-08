import { describe, expect, it } from "bun:test";
import { Elysia } from "elysia";

import type {
	GetAdventStatsInput,
	GetAdventStatsResult,
} from "../../../../src/modules/advent-stats/application/GetAdventStats";
import type {
	GetEconomyStatsInput,
	GetEconomyStatsResult,
} from "../../../../src/modules/economy-stats/application/GetEconomyStats";
import { createAdminInsightsRouter } from "../../../../src/server/routes/admin-insights-router";
import { mapDomainErrorStatus } from "../../../../src/server/server";
import { AuthenticationError } from "../../../../src/shared/errors/AuthenticationError";
import { ForbiddenError } from "../../../../src/shared/errors/ForbiddenError";
import { NotFoundError } from "../../../../src/shared/errors/NotFoundError";

const NOW = new Date("2026-12-07T12:00:00.000Z");

const ECONOMY: GetEconomyStatsResult = {
	from: "2026-11-07T12:00:00.000Z",
	to: "2026-12-07T12:00:00.000Z",
	range: { earned: 10, spent: 5, earners: 1, spenders: 1 },
	byKind: [],
	byDay: [],
	balances: {
		total: 5,
		holders: [],
		holders500ActiveLast7Days: 0,
		holders500OnEvoduelLast30Days: 0,
	},
	store: [],
	buyers: [],
};

const ADVENT: GetAdventStatsResult = {
	calendar: {
		id: "advent-2026",
		name: "Aldea de Adviento",
		format: "goat",
		startsAt: "2026-12-01T00:00:00.000Z",
		endsAt: "2026-12-31T00:00:00.000Z",
		recoveryPrice: 60,
		doorCount: 24,
	},
	now: NOW.toISOString(),
	openDay: 7,
	doors: [],
	players: { total: 0, clearedAny: 0, byDoorsCleared: [] },
	essence: { prizes: 0, die: 0, recoveries: 0 },
	leaders: [],
};

function buildApp() {
	const economyCalls: GetEconomyStatsInput[] = [];
	const adventCalls: GetAdventStatsInput[] = [];
	const app = new Elysia().onError(mapDomainErrorStatus).use(
		createAdminInsightsRouter({
			authorizer: {
				requireAdmin: (token) => {
					if (!token) throw new AuthenticationError("missing");
					if (token !== "admin-token") throw new ForbiddenError("admin required");
					return { userId: "admin-1" };
				},
			},
			getEconomyStats: {
				run: async (input) => {
					economyCalls.push(input);
					return ECONOMY;
				},
			},
			getAdventStats: {
				run: async (input) => {
					adventCalls.push(input);
					if (input.calendarId === "missing") throw new NotFoundError("not found");
					return ADVENT;
				},
			},
			clock: () => NOW,
		}),
	);
	return { app, economyCalls, adventCalls };
}

function get(path: string, token?: string) {
	return new Request(`http://localhost/admin/stats${path}`, {
		headers: token ? { Authorization: `Bearer ${token}` } : {},
	});
}

describe("admin economy stats route", () => {
	it("answers 401 without a token and 403 for a non-admin", async () => {
		const { app, economyCalls } = buildApp();

		expect((await app.handle(get("/economy"))).status).toBe(401);
		expect((await app.handle(get("/economy", "user-token"))).status).toBe(403);
		expect(economyCalls).toHaveLength(0);
	});

	it("answers the report to an admin, passing days and the clock", async () => {
		const { app, economyCalls } = buildApp();

		const response = await app.handle(get("/economy?days=7", "admin-token"));

		expect(response.status).toBe(200);
		expect(await response.json()).toEqual(ECONOMY);
		expect(economyCalls).toEqual([{ days: 7, now: NOW }]);
	});

	it("leaves the default day count to the use case", async () => {
		const { app, economyCalls } = buildApp();

		await app.handle(get("/economy", "admin-token"));

		expect(economyCalls).toEqual([{ days: undefined, now: NOW }]);
	});

	it("rejects a day count outside 1..365", async () => {
		const { app, economyCalls } = buildApp();

		expect((await app.handle(get("/economy?days=0", "admin-token"))).status).toBe(422);
		expect((await app.handle(get("/economy?days=366", "admin-token"))).status).toBe(422);
		expect(economyCalls).toHaveLength(0);
	});
});

describe("admin advent stats route", () => {
	it("answers 401 without a token and 403 for a non-admin", async () => {
		const { app, adventCalls } = buildApp();

		expect((await app.handle(get("/advent"))).status).toBe(401);
		expect((await app.handle(get("/advent", "user-token"))).status).toBe(403);
		expect(adventCalls).toHaveLength(0);
	});

	it("answers the report to an admin, passing the calendar id and the clock", async () => {
		const { app, adventCalls } = buildApp();

		const response = await app.handle(get("/advent?calendarId=advent-2026", "admin-token"));

		expect(response.status).toBe(200);
		expect(await response.json()).toEqual(ADVENT);
		expect(adventCalls).toEqual([{ calendarId: "advent-2026", now: NOW }]);
	});

	it("answers 404 for an unknown calendar", async () => {
		const { app } = buildApp();

		expect((await app.handle(get("/advent?calendarId=missing", "admin-token"))).status).toBe(404);
	});
});
