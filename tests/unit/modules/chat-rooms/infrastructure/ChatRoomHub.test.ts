import { describe, expect, it } from "bun:test";

import {
	CHAT_ROOM_STREAMS_PER_USER,
	CHAT_ROOM_STREAMS_TOTAL,
	ChatRoomHub,
	type ChatRoomHubEvent,
	type ChatRoomSubscriberClient,
} from "../../../../../src/modules/chat-rooms/infrastructure/ChatRoomHub";

const CHANNEL = "chat:rooms";
type Callback = (message: string, channel: string) => void;

// Mirrors Bun's RedisClient: callbacks stay registered client-side across a reconnect while
// the server forgets every subscription, and subscribe appends a callback without deduping.
class FakeSubscriber implements ChatRoomSubscriberClient {
	calls: string[] = [];
	failNext: Error | null = null;
	closed = false;
	onconnect: (() => void) | null = null;
	onclose: ((error: Error) => void) | null = null;
	private connected = false;
	private callbacks: Callback[] = [];
	private serverSubscribed = false;

	async subscribe(channel: string, listener: Callback) {
		this.connect();
		this.calls.push(`subscribe:${channel}`);
		this.throwIfFailing();
		this.callbacks.push(listener);
		this.serverSubscribed = true;
		return 1;
	}

	async unsubscribe(channel: string) {
		this.connect();
		this.calls.push(`unsubscribe:${channel}`);
		this.throwIfFailing();
		this.callbacks = [];
		this.serverSubscribed = false;
	}

	close() {
		this.closed = true;
	}

	reconnect() {
		this.serverSubscribed = false;
		this.onconnect?.();
	}

	giveUp() {
		this.serverSubscribed = false;
		this.onclose?.(new Error("connection lost"));
	}

	deliver(payload: unknown, channel = CHANNEL) {
		if (!this.serverSubscribed) return;
		const raw = typeof payload === "string" ? payload : JSON.stringify(payload);
		for (const callback of this.callbacks) callback(raw, channel);
	}

	callbackCount() {
		return this.callbacks.length;
	}

	private connect() {
		if (this.connected) return;
		this.connected = true;
		this.onconnect?.();
	}

	private throwIfFailing() {
		const error = this.failNext;
		this.failNext = null;
		if (error) throw error;
	}
}

function setup(options: { failFirstSubscribe?: boolean } = {}) {
	const clients: FakeSubscriber[] = [];
	const errors: string[] = [];
	const hub = new ChatRoomHub({ error: (error) => errors.push(String(error)) }, () => {
		const client = new FakeSubscriber();
		if (options.failFirstSubscribe && clients.length === 0) client.failNext = new Error("down");
		clients.push(client);
		return client;
	});
	const received: ChatRoomHubEvent[] = [];
	const listen = (userId = "u-1", room = "global") =>
		hub.tryRegister(room, userId, (event) => received.push(event));
	return { hub, clients, errors, received, listen };
}

const message = (id: number, room = "global") => ({
	type: "message",
	room,
	message: {
		id,
		author: { userId: "u-9", username: "Syrus", admin: false },
		body: "hi",
		createdAt: "2026-12-30T20:00:00.000Z",
	},
});

describe("ChatRoomHub", () => {
	it("subscribes once, on the first stream, and delivers events to every stream", async () => {
		const { hub, clients, received, listen } = setup();
		const other: ChatRoomHubEvent[] = [];

		listen();
		hub.tryRegister("global", "u-2", (event) => other.push(event));
		await hub.whenSettled();
		clients[0].deliver(message(1));
		clients[0].deliver({ type: "deleted", room: "global", id: 1 });

		expect(clients).toHaveLength(1);
		expect(clients[0].calls).toEqual([`subscribe:${CHANNEL}`]);
		expect(received).toEqual([
			message(1),
			{ type: "deleted", room: "global", id: 1 },
		] as ChatRoomHubEvent[]);
		expect(other).toEqual(received);
	});

	it("stays subscribed when the last stream leaves, and stops delivering to it", async () => {
		const { hub, clients, received, listen } = setup();

		const leave = listen();
		await hub.whenSettled();
		leave?.();
		leave?.();
		listen("u-2");
		await hub.whenSettled();
		clients[0].deliver(message(2));

		expect(clients[0].calls).toEqual([`subscribe:${CHANNEL}`]);
		expect(hub.listenerCount()).toBe(1);
		expect(received).toEqual([message(2)] as ChatRoomHubEvent[]);
	});

	it("delivers an event to the streams of its room only", async () => {
		const { hub, clients, received, listen } = setup();
		const side: ChatRoomHubEvent[] = [];

		listen();
		hub.tryRegister("side", "u-1", (event) => side.push(event));
		await hub.whenSettled();
		clients[0].deliver(message(1));
		clients[0].deliver(message(1, "side"));
		clients[0].deliver({ type: "deleted", room: "side", id: 1 });

		expect(received).toEqual([message(1)] as ChatRoomHubEvent[]);
		expect(side).toEqual([
			message(1, "side"),
			{ type: "deleted", room: "side", id: 1 },
		] as ChatRoomHubEvent[]);
	});

	it("resets the streams of every room after Redis reconnects", async () => {
		const { hub, clients, received, listen } = setup();
		const side: ChatRoomHubEvent[] = [];

		listen();
		hub.tryRegister("side", "u-2", (event) => side.push(event));
		await hub.whenSettled();
		clients[0].reconnect();
		await hub.whenSettled();

		expect(received).toEqual([{ type: "reset" }]);
		expect(side).toEqual([{ type: "reset" }]);
	});

	it("drops and logs events it cannot read", async () => {
		const { hub, clients, received, errors, listen } = setup();

		listen();
		await hub.whenSettled();
		clients[0].deliver("{not json");
		clients[0].deliver({ type: "deleted", room: "global", id: "1" });
		clients[0].deliver({ type: "deleted", id: 1 });

		expect(received).toEqual([]);
		expect(errors).toHaveLength(3);
	});

	it("refuses an account's fourth stream, whatever the room, and any stream above the instance total", async () => {
		const { hub, listen } = setup();

		for (let i = 0; i < CHAT_ROOM_STREAMS_PER_USER; i++) expect(listen("u-1")).not.toBeNull();
		expect(listen("u-1", "side")).toBeNull();
		for (let i = 0; hub.listenerCount() < CHAT_ROOM_STREAMS_TOTAL; i++) listen(`user-${i}`);
		expect(listen("someone-new")).toBeNull();
	});

	it("subscribes again after Redis reconnects, without doubling callbacks, and resets the streams", async () => {
		const { hub, clients, received, listen } = setup();

		listen();
		await hub.whenSettled();
		clients[0].reconnect();
		await hub.whenSettled();
		clients[0].deliver(message(3));

		expect(clients[0].calls).toEqual([
			`subscribe:${CHANNEL}`,
			`unsubscribe:${CHANNEL}`,
			`subscribe:${CHANNEL}`,
		]);
		expect(clients[0].callbackCount()).toBe(1);
		expect(received).toEqual([{ type: "reset" }, message(3)] as ChatRoomHubEvent[]);
	});

	it("opens a new client when the old one gives up, and resets the streams once subscribed", async () => {
		const { hub, clients, received, errors, listen } = setup();

		listen();
		await hub.whenSettled();
		clients[0].giveUp();
		await hub.whenSettled();
		clients[1].deliver(message(4));

		expect(clients).toHaveLength(2);
		expect(errors[0]).toContain("subscriber closed");
		expect(received).toEqual([{ type: "reset" }, message(4)] as ChatRoomHubEvent[]);
	});

	it("logs a failed subscribe and retries on the next stream", async () => {
		const { hub, clients, errors, listen } = setup({ failFirstSubscribe: true });
		listen();
		await hub.whenSettled();

		expect(errors[0]).toContain("could not subscribe");
		listen("u-2");
		await hub.whenSettled();
		expect(clients[0].calls).toEqual([`subscribe:${CHANNEL}`, `subscribe:${CHANNEL}`]);
		expect(clients[0].callbackCount()).toBe(1);
	});
});
