import { describe, expect, it } from "bun:test";
import { Elysia } from "elysia";

import type {
	GetAccountProfile,
	GetAccountProfileInput,
} from "../../../../src/modules/player-insights/application/GetAccountProfile";
import type {
	GetUnregisteredProfile,
	GetUnregisteredProfileInput,
} from "../../../../src/modules/player-insights/application/GetUnregisteredProfile";
import type { PlayerProfileResult } from "../../../../src/modules/player-insights/application/PlayerProfileResult";
import type {
	SearchPlayers,
	SearchPlayersInput,
	SearchPlayersResult,
} from "../../../../src/modules/player-insights/application/SearchPlayers";
import { createAdminPlayersRouter } from "../../../../src/server/routes/admin-players-router";
import { mapDomainErrorStatus } from "../../../../src/server/server";
import { AuthenticationError } from "../../../../src/shared/errors/AuthenticationError";
import { ForbiddenError } from "../../../../src/shared/errors/ForbiddenError";
import { NotFoundError } from "../../../../src/shared/errors/NotFoundError";

const NOW = new Date("2026-12-04T18:00:00.000Z");

const SEARCH: SearchPlayersResult = { accounts: [], unregistered: [] };

const PROFILE: PlayerProfileResult = {
	account: null,
	name: "OogaBooga09",
	from: "2026-11-04T18:00:00.000Z",
	to: "2026-12-04T18:00:00.000Z",
	totals: {
		rankedMatches: 0,
		rankedWins: 0,
		unrankedMatches: 1,
		unrankedWins: 1,
		allTimeRankedMatches: 0,
		firstPlayedAt: null,
		lastPlayedAt: null,
	},
	byDay: [],
	byFormat: [],
	byClient: [],
	rivals: [],
	recentMatches: [],
	lookalikes: [],
};

function buildApp() {
	const searches: SearchPlayersInput[] = [];
	const accounts: GetAccountProfileInput[] = [];
	const names: GetUnregisteredProfileInput[] = [];
	const app = new Elysia().onError(mapDomainErrorStatus).use(
		createAdminPlayersRouter({
			authorizer: {
				requireAdmin: (token) => {
					if (!token) throw new AuthenticationError("missing");
					if (token !== "admin-token") throw new ForbiddenError("admin required");
					return { userId: "admin-1" };
				},
			},
			searchPlayers: {
				run: async (input: SearchPlayersInput) => {
					searches.push(input);
					return SEARCH;
				},
			} as unknown as SearchPlayers,
			getAccountProfile: {
				run: async (input: GetAccountProfileInput) => {
					accounts.push(input);
					if (input.id === "ghost") throw new NotFoundError("no account");
					return { ...PROFILE, name: input.id };
				},
			} as unknown as GetAccountProfile,
			getUnregisteredProfile: {
				run: async (input: GetUnregisteredProfileInput) => {
					names.push(input);
					return PROFILE;
				},
			} as unknown as GetUnregisteredProfile,
			clock: () => NOW,
		}),
	);
	return { app, searches, accounts, names };
}

function get(path: string, token = "admin-token") {
	return new Request(`http://localhost/admin/players${path}`, {
		headers: { Authorization: `Bearer ${token}` },
	});
}

describe("admin players routes", () => {
	it("answers only admins", async () => {
		const { app, searches } = buildApp();

		expect(
			(await app.handle(new Request("http://localhost/admin/players/search?q=dizzy"))).status,
		).toBe(401);
		expect((await app.handle(get("/search?q=dizzy", "user-token"))).status).toBe(403);
		expect(searches).toHaveLength(0);
	});

	it("searches with the query and the clock", async () => {
		const { app, searches } = buildApp();

		const response = await app.handle(get("/search?q=dizzy"));

		expect(response.status).toBe(200);
		expect(await response.json()).toEqual(SEARCH);
		expect(searches).toEqual([{ q: "dizzy", now: NOW }]);
		expect((await app.handle(get("/search?q=a"))).status).toBe(422);
	});

	it("reads an account profile with optional days and answers 404 for an unknown one", async () => {
		const { app, accounts } = buildApp();

		const response = await app.handle(get("/account/u-1?days=7"));

		expect(response.status).toBe(200);
		expect((await response.json()).name).toBe("u-1");
		expect((await app.handle(get("/account/ghost"))).status).toBe(404);
		expect((await app.handle(get("/account/u-1?days=400"))).status).toBe(422);
		expect(accounts).toEqual([
			{ id: "u-1", days: 7, now: NOW },
			{ id: "ghost", days: undefined, now: NOW },
		]);
	});

	it("reads a name without account by its exact name", async () => {
		const { app, names } = buildApp();

		const response = await app.handle(get("/unregistered?name=Duelista%207627"));

		expect(response.status).toBe(200);
		expect(await response.json()).toEqual(PROFILE);
		expect(names).toEqual([{ name: "Duelista 7627", days: undefined, now: NOW }]);
		expect((await app.handle(get("/unregistered"))).status).toBe(422);
	});
});
