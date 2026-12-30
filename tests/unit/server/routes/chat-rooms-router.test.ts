import { describe, expect, it } from "bun:test";
import { Elysia } from "elysia";

import { createRequireUser } from "../../../../src/server/auth/requireUser";
import {
	type ChatRoomsRouterDependencies,
	createChatRoomsRouter,
} from "../../../../src/server/routes/chat-rooms-router";
import { mapDomainErrorStatus } from "../../../../src/server/server";
import { AuthenticationError } from "../../../../src/shared/errors/AuthenticationError";
import { ForbiddenError } from "../../../../src/shared/errors/ForbiddenError";
import { NotFoundError } from "../../../../src/shared/errors/NotFoundError";
import { TooManyRequestsError } from "../../../../src/shared/errors/TooManyRequestsError";

const NOW = new Date("2026-12-30T20:10:00.000Z");
const message = {
	id: 7,
	author: { userId: "u-1", username: "Jaden", admin: false },
	body: "hi",
	createdAt: "2026-12-30T20:05:00.000Z",
};

type Call = { useCase: string; input: unknown };

function buildApp(enabled = true) {
	const calls: Call[] = [];
	const answers = {
		history: (): unknown => ({ messages: [message], writer: "allowed" }),
		post: (): unknown => message,
		remove: (): unknown => undefined,
	};
	const record = (useCase: keyof typeof answers) => ({
		run: (async (input: unknown) => {
			calls.push({ useCase, input });
			return answers[useCase]();
		}) as never,
	});
	const deps: ChatRoomsRouterDependencies = {
		enabled,
		authorizer: {
			requireAdmin: (token) => {
				if (!token) throw new AuthenticationError("missing");
				if (token !== "admin-token") throw new ForbiddenError("admin required");
				return { userId: "admin-1" };
			},
		},
		requireUser: createRequireUser({
			revokedSessions: { isRevoked: async () => false },
			jwt: { decode: (token) => ({ id: token }) },
			activeBans: { execute: async (userId) => (userId === "banned" ? { userId } : null) },
		}),
		clock: () => NOW,
		history: record("history"),
		post: record("post"),
		remove: record("remove"),
	};
	const app = new Elysia().onError(mapDomainErrorStatus).use(createChatRoomsRouter(deps));
	return { app, calls, answers };
}

function send(method: string, path: string, token?: string, body?: unknown) {
	const headers: Record<string, string> = {};
	if (token) headers.authorization = `Bearer ${token}`;
	if (body !== undefined) headers["content-type"] = "application/json";
	return new Request(`http://localhost/chat/rooms${path}`, {
		method,
		headers,
		body: body === undefined ? undefined : JSON.stringify(body),
	});
}

describe("chat rooms router", () => {
	it("reads a room for a signed-in account", async () => {
		const { app, calls } = buildApp();

		const response = await app.handle(send("GET", "/global/messages", "u-1"));

		expect(response.status).toBe(200);
		expect(await response.json()).toEqual({ messages: [message], writer: "allowed" });
		expect(calls).toEqual([
			{ useCase: "history", input: { room: "global", userId: "u-1", now: NOW } },
		]);
	});

	it("asks for a token and refuses a banned account", async () => {
		const { app, calls } = buildApp();

		expect((await app.handle(send("GET", "/global/messages"))).status).toBe(401);
		expect((await app.handle(send("GET", "/global/messages", "banned"))).status).toBe(403);
		expect(
			(await app.handle(send("POST", "/global/messages", "banned", { body: "hi" }))).status,
		).toBe(403);
		expect(calls).toEqual([]);
	});

	it("stores a message and answers 201 with it", async () => {
		const { app, calls } = buildApp();

		const response = await app.handle(send("POST", "/global/messages", "u-1", { body: "hi" }));

		expect(response.status).toBe(201);
		expect(await response.json()).toEqual(message);
		expect(calls).toEqual([
			{ useCase: "post", input: { room: "global", userId: "u-1", body: "hi", now: NOW } },
		]);
	});

	it("maps the use case refusals to their status", async () => {
		const { app, answers } = buildApp();
		const post = () => app.handle(send("POST", "/global/messages", "u-1", { body: "hi" }));

		answers.post = () => {
			throw new ForbiddenError("Cannot write in this chat room: unverified");
		};
		const refused = await post();
		expect(refused.status).toBe(403);
		expect(await refused.text()).toContain("unverified");

		answers.post = () => {
			throw new TooManyRequestsError("slow down");
		};
		expect((await post()).status).toBe(429);

		answers.post = () => {
			throw new NotFoundError("Chat room nowhere not found");
		};
		expect((await post()).status).toBe(404);
	});

	it("refuses a body over 200 characters and a malformed room key before any use case", async () => {
		const { app, calls } = buildApp();

		const long = await app.handle(
			send("POST", "/global/messages", "u-1", { body: "x".repeat(201) }),
		);
		const key = await app.handle(send("GET", "/Not_A_Key/messages", "u-1"));

		expect(long.status).toBe(422);
		expect(key.status).toBe(422);
		expect(calls).toEqual([]);
	});

	it("lets only an admin remove a message", async () => {
		const { app, calls } = buildApp();

		expect((await app.handle(send("DELETE", "/global/messages/7", "u-1"))).status).toBe(403);
		const response = await app.handle(send("DELETE", "/global/messages/7", "admin-token"));

		expect(response.status).toBe(204);
		expect(calls).toEqual([
			{ useCase: "remove", input: { room: "global", messageId: 7, adminUserId: "admin-1" } },
		]);
	});

	it("answers 404 on every route while switched off, token or not", async () => {
		const { app, calls } = buildApp(false);

		const responses = await Promise.all([
			app.handle(send("GET", "/global/messages")),
			app.handle(send("GET", "/global/messages", "u-1")),
			app.handle(send("POST", "/global/messages", "u-1", { body: "x".repeat(201) })),
			app.handle(send("DELETE", "/global/messages/7", "admin-token")),
		]);

		expect(responses.map((response) => response.status)).toEqual([404, 404, 404, 404]);
		expect(calls).toEqual([]);
	});
});
