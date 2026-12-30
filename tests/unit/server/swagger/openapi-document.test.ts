import { beforeAll, describe, expect, it } from "bun:test";
import { Value } from "@sinclair/typebox/value";
import { Elysia, type TSchema } from "elysia";

import { mountApiV1Routes } from "../../../../src/server/server";
import { createSwagger } from "../../../../src/server/swagger";

type Operation = {
	tags?: string[];
	summary?: string;
	security?: Record<string, string[]>[];
	responses?: Record<
		string,
		{ description?: string; content?: Record<string, { schema?: unknown }> }
	>;
};

type OpenApiDocument = {
	info: { title: string; version: string; description?: string };
	servers?: { url: string }[];
	tags?: { name: string; description?: string }[];
	"x-tagGroups"?: { name: string; tags: string[] }[];
	paths: Record<string, Record<string, Operation>>;
};

// Operations that require `Authorization: Bearer <token>`: their handler (or a
// guard in front of it) reads the caller's token. Adding a protected route
// requires adding it here, and the document must mark exactly these with
// bearerAuth. `reset-account-password` reads the reset-link token from the same
// header, so it is listed too.
const PROTECTED_OPERATIONS = [
	"GET /api/v1/me/donor-code",
	"POST /api/v1/users/change-email",
	"GET /api/v1/users/email-verification",
	"POST /api/v1/users/email-verification/resend",
	"GET /api/v1/auth/discord/link",
	"POST /api/v1/auth/discord/link",
	"DELETE /api/v1/auth/discord/link",
	"PUT /api/v1/me/push-subscriptions",
	"DELETE /api/v1/me/push-subscriptions",
	"GET /api/v1/me/formats",
	"PUT /api/v1/me/formats",
	"GET /api/v1/me/sessions",
	"DELETE /api/v1/me/sessions",
	"DELETE /api/v1/me/sessions/{id}",
	"GET /api/v1/me/decks",
	"PUT /api/v1/me/decks/{id}",
	"DELETE /api/v1/me/decks/{id}",
	"GET /api/v1/me/player-reports/matches",
	"POST /api/v1/me/player-reports/",
	"GET /api/v1/admin/player-reports/",
	"GET /api/v1/admin/player-reports/{id}",
	"POST /api/v1/admin/player-reports/{id}/reviews",
	"POST /api/v1/users/reset-account-password",
	"POST /api/v1/users/change-username",
	"POST /api/v1/users/game-password",
	"POST /api/v1/users/upgrade-password",
	"POST /api/v1/users/change-account-password",
	"POST /api/v1/users/{userId}/ban",
	"POST /api/v1/users/{userId}/unban",
	"GET /api/v1/users/{userId}/ban/active",
	"GET /api/v1/users/{userId}/ban/history",
	"POST /api/v1/game-tickets/",
	"GET /api/v1/me/cosmetics/",
	"GET /api/v1/me/cosmetics/{id}/assets",
	"GET /api/v1/me/loadout/",
	"PUT /api/v1/me/loadout/",
	"GET /api/v1/me/emote-bar/",
	"PUT /api/v1/me/emote-bar/",
	"GET /api/v1/me/avatar/",
	"PUT /api/v1/me/avatar/",
	"DELETE /api/v1/me/avatar/",
	"GET /api/v1/me/missions/",
	"POST /api/v1/me/missions/{code}/claim",
	"GET /api/v1/me/essence/",
	"GET /api/v1/shop/",
	"POST /api/v1/shop/{cosmeticId}/purchase",
	"GET /api/v1/events/{eventId}",
	"POST /api/v1/events/{eventId}/runs",
	"GET /api/v1/event-runs/me",
	"POST /api/v1/event-runs/{runId}/duel",
	"GET /api/v1/advent-calendars/{calendarId}",
	"POST /api/v1/advent-calendars/{calendarId}/doors/{day}/duel",
	"POST /api/v1/advent-calendars/{calendarId}/doors/{day}/roll",
	"POST /api/v1/advent-calendars/{calendarId}/doors/{day}/recover",
	"GET /api/v1/admin/cosmetics/",
	"POST /api/v1/admin/cosmetics/",
	"POST /api/v1/admin/cosmetics/{id}/grants",
	"PUT /api/v1/admin/cosmetics/{id}",
	"PUT /api/v1/admin/cosmetics/{id}/preview",
	"POST /api/v1/admin/matches/annulments",
	"POST /api/v1/admin/matches/annulments/reversals",
	"GET /api/v1/admin/stats/activity",
	"GET /api/v1/admin/stats/pulse",
	"GET /api/v1/admin/stats/hourly",
	"GET /api/v1/admin/players/search",
	"GET /api/v1/admin/players/account/{id}",
	"GET /api/v1/admin/players/unregistered",
	"GET /api/v1/admin/stats/economy",
	"GET /api/v1/admin/stats/advent",
	"GET /api/v1/admin/events/",
	"GET /api/v1/admin/events/{eventId}/stats",
	"POST /api/v1/lightning/",
	"POST /api/v1/lightning/{id}/cancel",
	"POST /api/v1/lightning/{id}/entries",
	"DELETE /api/v1/lightning/{id}/entries/me",
	"POST /api/v1/lightning/{id}/entries/me/pause",
	"POST /api/v1/lightning/{id}/entries/me/resume",
	"GET /api/v1/lightning/{id}/me",
	"GET /api/v1/lightning/me/active",
	"GET /api/v1/lightning/{id}/chat",
	"POST /api/v1/lightning/{id}/chat",
	"DELETE /api/v1/lightning/{id}/chat/{messageId}",
	"GET /api/v1/lightning/{id}/chat/stream",
	"GET /api/v1/chat/rooms/{room}/messages",
	"POST /api/v1/chat/rooms/{room}/messages",
	"DELETE /api/v1/chat/rooms/{room}/messages/{id}",
	"GET /api/v1/chat/rooms/{room}/stream",
	"POST /api/v1/chat/rooms/{room}/messages/{id}/report",
	"GET /api/v1/admin/chat/reports",
];

// Operations whose success has no body; they declare it with `emptyOk`.
const EMPTY_BODY_OPERATIONS = [
	"POST /api/v1/auth/logout",
	"DELETE /api/v1/auth/discord/link",
	"PUT /api/v1/me/push-subscriptions",
	"DELETE /api/v1/me/push-subscriptions",
	"DELETE /api/v1/me/sessions",
	"DELETE /api/v1/me/sessions/{id}",
	"DELETE /api/v1/me/decks/{id}",
	"POST /api/v1/users/change-username",
	"POST /api/v1/users/change-account-password",
	"DELETE /api/v1/lightning/{id}/chat/{messageId}",
	"DELETE /api/v1/me/avatar/",
	"DELETE /api/v1/chat/rooms/{room}/messages/{id}",
	"POST /api/v1/chat/rooms/{room}/messages/{id}/report",
];

// Operations that answer with a Server-Sent Events stream instead of a JSON body; they
// declare a 2xx text/event-stream response.
const STREAM_OPERATIONS = [
	"GET /api/v1/lightning/{id}/chat/stream",
	"GET /api/v1/chat/rooms/{room}/stream",
];

// Operations the browser opens as a page navigation and that always answer with a
// redirect; they declare a 302 response instead of a 2xx one.
const REDIRECT_OPERATIONS = ["GET /api/v1/auth/discord/start", "GET /api/v1/auth/discord/callback"];

// Operations that still lack a 2xx application/json schema. This list only
// shrinks: documenting an operation's response requires removing it here.
const PENDING_RESPONSE_SCHEMAS: string[] = [];

// Tags that only ever labeled tournament operations. Retired along with the
// tournaments module: neither the tags nor any /tournaments operation may
// reappear in the document.
const RETIRED_TOURNAMENT_TAGS = [
	"Tournaments",
	"Lightning Tournaments",
	"Bracket Management",
	"Match Management",
];

const successResponses = (operation: Operation) =>
	Object.entries(operation.responses ?? {})
		.filter(([status]) => status.startsWith("2"))
		.map(([, response]) => response);

const hasJsonSuccessSchema = (operation: Operation) =>
	successResponses(operation).some(
		(response) => response.content?.["application/json"]?.schema !== undefined,
	);

const hasEmptySuccess = (operation: Operation) =>
	successResponses(operation).some((response) => response.content === undefined);

type DocumentedRoute = {
	method: string;
	path: string;
	hooks: {
		detail?: {
			responses?: Record<
				string,
				{ content?: Record<string, { schema?: TSchema; example?: unknown }> }
			>;
		};
	};
};

describe("OpenAPI document", () => {
	let document: OpenApiDocument;
	let operations: { key: string; operation: Operation }[];
	let routes: DocumentedRoute[];

	beforeAll(async () => {
		const app = mountApiV1Routes(new Elysia().use(createSwagger())) as unknown as Elysia;
		routes = app.routes as unknown as DocumentedRoute[];
		const response = await app.handle(new Request("http://localhost/swagger/json"));
		document = (await response.json()) as OpenApiDocument;
		operations = Object.entries(document.paths).flatMap(([path, methods]) =>
			Object.entries(methods).map(([method, operation]) => ({
				key: `${method.toUpperCase()} ${path}`,
				operation,
			})),
		);
	});

	it("documents the routes mounted under /api/v1", () => {
		expect(operations.length).toBeGreaterThan(30);
		expect(operations.every(({ key }) => key.includes(" /api/v1/"))).toBe(true);
	});

	it("serves community decks and their formats publicly", () => {
		for (const key of ["GET /api/v1/community-decks/", "GET /api/v1/community-decks/formats"]) {
			const found = operations.find((operation) => operation.key === key);

			expect(found).toBeDefined();
			expect(found?.operation.security).toBeUndefined();
		}
	});

	it("serves the lightning list, detail and ranking publicly", () => {
		for (const key of [
			"GET /api/v1/lightning/",
			"GET /api/v1/lightning/{id}",
			"GET /api/v1/lightning/rankings",
		]) {
			const found = operations.find((operation) => operation.key === key);

			expect(found).toBeDefined();
			expect(found?.operation.security).toBeUndefined();
		}
	});

	it("serves bot loadouts publicly with the same schema as a user's public loadout", () => {
		const bot = operations.find(({ key }) => key === "GET /api/v1/bots/{botName}/loadout");
		const user = operations.find(
			({ key }) => key === "GET /api/v1/users/by-username/{username}/loadout",
		);

		expect(bot).toBeDefined();
		expect(bot?.operation.security).toBeUndefined();
		expect(bot?.operation.responses?.["200"]?.content?.["application/json"]?.schema).toEqual(
			user?.operation.responses?.["200"]?.content?.["application/json"]?.schema,
		);
	});

	it("tells the caller whether the account counts as verified next to the email confirmation", () => {
		const found = operations.find(({ key }) => key === "GET /api/v1/users/email-verification");
		const schema = found?.operation.responses?.["200"]?.content?.["application/json"]?.schema as
			| { properties?: Record<string, unknown>; required?: string[] }
			| undefined;

		expect(Object.keys(schema?.properties ?? {}).sort()).toEqual(["accountVerified", "verified"]);
		expect(schema?.required?.slice().sort()).toEqual(["accountVerified", "verified"]);
	});

	it("describes the whole platform instead of only tournaments", () => {
		expect(document.info.title).toBe("Evolution API");
		expect(document.info.title).not.toMatch(/tournament/i);
	});

	it("gives every operation at least one tag", () => {
		const untagged = operations
			.filter(({ operation }) => (operation.tags ?? []).length === 0)
			.map(({ key }) => key);
		expect(untagged).toEqual([]);
	});

	it("declares exactly the tags the operations use", () => {
		const used = new Set(operations.flatMap(({ operation }) => operation.tags ?? []));
		const declared = (document.tags ?? []).map((tag) => tag.name);
		expect([...declared].sort()).toEqual([...used].sort());
		expect((document.tags ?? []).every((tag) => (tag.description ?? "").length > 0)).toBe(true);
	});

	it("gives every operation a summary", () => {
		const withoutSummary = operations
			.filter(({ operation }) => (operation.summary ?? "").trim().length === 0)
			.map(({ key }) => key);
		expect(withoutSummary).toEqual([]);
	});

	it("declares bearerAuth on exactly the protected operations", () => {
		const secured = operations
			.filter(({ operation }) =>
				operation.security?.some((requirement) => "bearerAuth" in requirement),
			)
			.map(({ key }) => key);
		expect([...secured].sort()).toEqual([...PROTECTED_OPERATIONS].sort());
	});

	it("publishes the package version and the production and local servers", () => {
		expect(document.info.version).toMatch(/^\d+\.\d+\.\d+(?:[-+][\w.-]+)?$/);
		expect((document.servers ?? []).map((server) => server.url)).toEqual([
			"https://api.evolutionygo.com",
			"http://localhost:3000",
		]);
	});

	it("declares a success response schema on every operation not pending one", () => {
		const exempt = new Set([
			...EMPTY_BODY_OPERATIONS,
			...STREAM_OPERATIONS,
			...REDIRECT_OPERATIONS,
			...PENDING_RESPONSE_SCHEMAS,
		]);
		const undocumented = operations
			.filter(({ key, operation }) => !exempt.has(key) && !hasJsonSuccessSchema(operation))
			.map(({ key }) => key);
		expect(undocumented).toEqual([]);
	});

	it("declares a text/event-stream success on every stream operation", () => {
		const byKey = new Map(operations.map(({ key, operation }) => [key, operation]));
		const invalid = STREAM_OPERATIONS.filter((key) => {
			const operation = byKey.get(key);
			return (
				operation === undefined ||
				!successResponses(operation).some(
					(response) => response.content?.["text/event-stream"]?.schema !== undefined,
				)
			);
		});
		expect(invalid).toEqual([]);
	});

	it("declares a 302 response and no success response on every redirect operation", () => {
		const byKey = new Map(operations.map(({ key, operation }) => [key, operation]));
		const invalid = REDIRECT_OPERATIONS.filter((key) => {
			const operation = byKey.get(key);
			return (
				operation === undefined ||
				operation.responses?.["302"] === undefined ||
				successResponses(operation).length > 0
			);
		});
		expect(invalid).toEqual([]);
	});

	it("declares empty-body successes without content", () => {
		const byKey = new Map(operations.map(({ key, operation }) => [key, operation]));
		const invalid = EMPTY_BODY_OPERATIONS.filter((key) => {
			const operation = byKey.get(key);
			return operation === undefined || !hasEmptySuccess(operation);
		});
		expect(invalid).toEqual([]);
	});

	it("keeps the pending allowlist limited to existing operations still without a schema", () => {
		const byKey = new Map(operations.map(({ key, operation }) => [key, operation]));
		const stale = PENDING_RESPONSE_SCHEMAS.filter((key) => {
			const operation = byKey.get(key);
			return operation === undefined || hasJsonSuccessSchema(operation);
		});
		expect(stale).toEqual([]);
		expect(PENDING_RESPONSE_SCHEMAS.filter((key) => EMPTY_BODY_OPERATIONS.includes(key))).toEqual(
			[],
		);
	});

	// The published document loses TypeBox's Kind symbols, so the check runs on the
	// schema objects the routes declare, which the document is generated from.
	it("gives every documented success example a shape its schema accepts", () => {
		const examples = routes.flatMap(({ method, path, hooks }) =>
			Object.entries(hooks.detail?.responses ?? {})
				.filter(([status]) => status.startsWith("2"))
				.map(([status, response]) => ({
					key: `${method} ${path} ${status}`,
					media: response.content?.["application/json"],
				}))
				.filter(({ media }) => media?.schema !== undefined && media.example !== undefined),
		);
		const invalid = examples
			.filter(({ media }) => !Value.Check(media?.schema as TSchema, media?.example))
			.map(({ key }) => key);

		expect(examples.length).toBeGreaterThan(0);
		expect(invalid).toEqual([]);
	});

	it("mounts no tournament routes and declares no tournament tags", () => {
		expect(operations.some(({ key }) => key.includes("/tournaments"))).toBe(false);

		const declared = (document.tags ?? []).map((tag) => tag.name);
		expect(RETIRED_TOURNAMENT_TAGS.some((tag) => declared.includes(tag))).toBe(false);
	});

	it("groups every declared tag exactly once", () => {
		const declared = (document.tags ?? []).map((tag) => tag.name);
		const grouped = (document["x-tagGroups"] ?? []).flatMap((group) => group.tags);
		expect(grouped.length).toBe(new Set(grouped).size);
		expect([...grouped].sort()).toEqual([...declared].sort());
	});
});
