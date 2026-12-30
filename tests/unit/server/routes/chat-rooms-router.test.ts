import { describe, expect, it } from "bun:test";
import { Elysia } from "elysia";

import type {
	ChatRoomReplay,
	GetChatRoomReplayInput,
} from "../../../../src/modules/chat-rooms/application/GetChatRoomReplay";
import {
	ChatRoomHub,
	type ChatRoomSubscriberClient,
} from "../../../../src/modules/chat-rooms/infrastructure/ChatRoomHub";
import { ChatRoomStreams } from "../../../../src/modules/chat-rooms/infrastructure/ChatRoomStreams";
import { createRequireUser } from "../../../../src/server/auth/requireUser";
import {
	type ChatRoomsRouterDependencies,
	createAdminChatReportsRouter,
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

const view = (id: number) => ({ ...message, id, body: `message ${id}` });
const CHANNEL = "chat:rooms";

class FakeSubscriber implements ChatRoomSubscriberClient {
	onconnect: (() => void) | null = null;
	onclose: ((error: Error) => void) | null = null;
	private connected = false;
	private readonly handlers = new Map<string, (message: string, channel: string) => void>();

	async subscribe(channel: string, listener: (message: string, channel: string) => void) {
		if (!this.connected) {
			this.connected = true;
			this.onconnect?.();
		}
		this.handlers.set(channel, listener);
		return 1;
	}

	async unsubscribe(channel: string) {
		this.handlers.delete(channel);
	}

	close() {
		this.handlers.clear();
	}

	deliver(payload: unknown) {
		this.handlers.get(CHANNEL)?.(JSON.stringify(payload), CHANNEL);
	}
}

type Call = { useCase: string; input: unknown };

function buildApp(enabled = true) {
	const calls: Call[] = [];
	const answers = {
		history: (): unknown => ({ messages: [message], writer: "allowed" }),
		post: (): unknown => message,
		remove: (): unknown => undefined,
		report: (): unknown => undefined,
		list: (): unknown => [],
	};
	const record = (useCase: keyof typeof answers) => ({
		run: (async (input: unknown) => {
			calls.push({ useCase, input });
			return answers[useCase]();
		}) as never,
	});
	const subscriber = new FakeSubscriber();
	const hub = new ChatRoomHub({ error: () => undefined }, () => subscriber);
	const replay = {
		answer: { messages: [], truncated: false } as ChatRoomReplay,
		/** Runs while the replay is being read, as live events arriving mid-replay would. */
		during: (): void => undefined,
		async run(input: GetChatRoomReplayInput) {
			calls.push({ useCase: "replay", input });
			if (input.room !== "global") throw new NotFoundError(`Chat room ${input.room} not found`);
			if (input.afterId === null) return { messages: [], truncated: false };
			replay.during();
			return replay.answer;
		},
	};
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
		report: record("report"),
		stream: new ChatRoomStreams(
			hub,
			replay,
			{ error: () => undefined },
			{ settleTimeoutMs: 50, repeat: () => () => undefined },
		),
	};
	const app = new Elysia()
		.onError(mapDomainErrorStatus)
		.use(createChatRoomsRouter(deps))
		.use(
			createAdminChatReportsRouter({
				enabled,
				authorizer: deps.authorizer,
				list: record("list"),
			}),
		);
	return { app, calls, answers, hub, subscriber, replay };
}

function send(
	method: string,
	path: string,
	token?: string,
	body?: unknown,
	extra: Record<string, string> = {},
) {
	const headers: Record<string, string> = { ...extra };
	if (token) headers.authorization = `Bearer ${token}`;
	if (body !== undefined) headers["content-type"] = "application/json";
	const base = path.startsWith("/admin") ? "" : "/chat/rooms";
	return new Request(`http://localhost${base}${path}`, {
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
			app.handle(send("GET", "/global/stream", "u-1")),
			app.handle(send("POST", "/global/messages/7/report", "u-1")),
			app.handle(send("GET", "/admin/chat/reports", "admin-token")),
		]);

		expect(responses.map((response) => response.status)).toEqual([
			404, 404, 404, 404, 404, 404, 404,
		]);
		expect(calls).toEqual([]);
	});
});

describe("chat rooms router — reports", () => {
	it("records a report for a signed-in account and answers 204", async () => {
		const { app, calls } = buildApp();

		expect((await app.handle(send("POST", "/global/messages/7/report"))).status).toBe(401);
		const response = await app.handle(send("POST", "/global/messages/7/report", "u-2"));

		expect(response.status).toBe(204);
		expect(calls).toEqual([
			{ useCase: "report", input: { room: "global", messageId: 7, reporterId: "u-2", now: NOW } },
		]);
	});

	it("lists the reports for an admin only, with the page it asked for", async () => {
		const { app, calls } = buildApp();

		expect((await app.handle(send("GET", "/admin/chat/reports"))).status).toBe(401);
		expect((await app.handle(send("GET", "/admin/chat/reports", "u-1"))).status).toBe(403);
		const all = await app.handle(send("GET", "/admin/chat/reports", "admin-token"));
		const page = await app.handle(
			send("GET", "/admin/chat/reports?room=global&before=40&limit=10", "admin-token"),
		);

		expect(all.status).toBe(200);
		expect(await all.json()).toEqual([]);
		expect(page.status).toBe(200);
		expect(calls).toEqual([
			{ useCase: "list", input: {} },
			{ useCase: "list", input: { room: "global", before: 40, limit: 10 } },
		]);
	});

	it("refuses a page above fifty and a cursor that is not a positive id", async () => {
		const { app, calls } = buildApp();
		const get = (query: string) =>
			app.handle(send("GET", `/admin/chat/reports?${query}`, "admin-token"));

		expect((await get("limit=51")).status).toBe(422);
		expect((await get("before=0")).status).toBe(422);
		expect(calls).toEqual([]);
	});
});

/** Reads the stream until `until` holds for the text so far, or fails after a short wait. */
async function readUntil(
	reader: ReadableStreamDefaultReader<Uint8Array>,
	until: (text: string) => boolean,
	state: { text: string },
) {
	const decoder = new TextDecoder();
	const deadline = Date.now() + 1000;
	while (!until(state.text)) {
		const remaining = deadline - Date.now();
		if (remaining <= 0) throw new Error(`Stream never matched; got: ${state.text}`);
		const chunk = await Promise.race([
			reader.read(),
			Bun.sleep(remaining).then(() => ({ done: true, value: undefined })),
		]);
		if (chunk.done) throw new Error(`Stream ended; got: ${state.text}`);
		state.text += decoder.decode(chunk.value, { stream: true });
	}
	return state.text;
}

const frame = (id: number) => `event: message\nid: ${id}\ndata: ${JSON.stringify(view(id))}\n\n`;
const live = (id: number, room = "global") => ({ type: "message", room, message: view(id) });
const OPEN = ": open\n\n";

describe("chat rooms router — stream", () => {
	it("answers 401, 403 and 404 before opening, without holding a stream", async () => {
		const { app, hub } = buildApp();

		expect((await app.handle(send("GET", "/global/stream"))).status).toBe(401);
		expect((await app.handle(send("GET", "/global/stream", "banned"))).status).toBe(403);
		expect((await app.handle(send("GET", "/nowhere/stream", "u-1"))).status).toBe(404);
		expect(hub.listenerCount()).toBe(0);
	});

	it("opens an unbuffered event stream and, without Last-Event-ID, sends only the live events of its room", async () => {
		const { app, calls, subscriber } = buildApp();

		const response = await app.handle(send("GET", "/global/stream", "u-1"));
		const reader = (response.body as ReadableStream<Uint8Array>).getReader();
		subscriber.deliver(live(4, "side"));
		subscriber.deliver(live(5));

		expect(response.status).toBe(200);
		expect(response.headers.get("content-type")).toStartWith("text/event-stream");
		expect(response.headers.get("cache-control")).toBe("no-cache");
		expect(response.headers.get("x-accel-buffering")).toBe("no");
		expect(await readUntil(reader, (text) => text.includes("id: 5"), { text: "" })).toBe(
			`${OPEN}${frame(5)}`,
		);
		expect(calls).toEqual([
			{ useCase: "replay", input: { room: "global", afterId: null, now: NOW } },
		]);
		await reader.cancel();
	});

	it("replays after Last-Event-ID, then the live events it held back, without repeats", async () => {
		const { app, subscriber, replay } = buildApp();
		replay.answer = { messages: [view(11), view(12)], truncated: false };
		replay.during = () => {
			subscriber.deliver(live(12));
			subscriber.deliver({ type: "deleted", room: "global", id: 11 });
			subscriber.deliver(live(13));
		};

		const response = await app.handle(
			send("GET", "/global/stream", "u-1", undefined, { "Last-Event-ID": "10" }),
		);
		const reader = (response.body as ReadableStream<Uint8Array>).getReader();
		const text = await readUntil(reader, (seen) => seen.includes("id: 13"), { text: "" });

		expect(text).toBe(
			`${OPEN}${frame(11)}${frame(12)}event: deleted\ndata: {"id":11}\n\n${frame(13)}`,
		);
		await reader.cancel();
	});

	it("sends reset when the room no longer holds what followed the cursor", async () => {
		const { app, replay } = buildApp();
		replay.answer = { messages: [], truncated: true };

		const response = await app.handle(
			send("GET", "/global/stream", "u-1", undefined, { "Last-Event-ID": "3" }),
		);
		const reader = (response.body as ReadableStream<Uint8Array>).getReader();

		expect(await readUntil(reader, (seen) => seen.includes("reset"), { text: "" })).toBe(
			`${OPEN}event: reset\ndata: {}\n\n`,
		);
		await reader.cancel();
	});

	it("refuses an account's fourth stream and frees the place when a reader leaves", async () => {
		const { app, hub } = buildApp();
		const open = () => app.handle(send("GET", "/global/stream", "u-1"));

		const first = await open();
		await open();
		await open();
		expect((await open()).status).toBe(429);

		await (first.body as ReadableStream<Uint8Array>).cancel();
		expect(hub.listenerCountOf("u-1")).toBe(2);
		expect((await open()).status).toBe(200);
		hub.close();
	});
});
