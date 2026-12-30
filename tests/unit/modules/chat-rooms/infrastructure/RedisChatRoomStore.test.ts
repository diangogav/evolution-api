import { describe, expect, it, mock } from "bun:test";
import type { RedisClient } from "bun";

import {
	CHAT_ROOM_APPEND_SCRIPT,
	RedisChatRoomStore,
} from "../../../../../src/modules/chat-rooms/infrastructure/RedisChatRoomStore";

const author = { userId: "u-1", username: "Jaden", admin: false };
const at = new Date("2026-12-30T20:00:00.000Z");
const member = (id: number, body = `message ${id}`) =>
	JSON.stringify({ id, author, body, createdAt: at.toISOString() });

function client(replies: Record<string, unknown>) {
	const send = mock(async (command: string, _args: string[]) => replies[command] ?? null);
	return { send, store: new RedisChatRoomStore({ send } as unknown as RedisClient) };
}

describe("RedisChatRoomStore", () => {
	it("takes the next id from the room's counter and adds and trims in one script", async () => {
		const { send, store } = client({ INCR: 7, EVAL: 1 });

		const stored = await store.append("global", { author, body: "hi", createdAt: at });

		expect(stored).toEqual({ id: 7, author, body: "hi", createdAt: at });
		expect(send.mock.calls[0]).toEqual(["INCR", ["chat:room:global:seq"]]);
		expect(send.mock.calls[1]).toEqual([
			"EVAL",
			[
				CHAT_ROOM_APPEND_SCRIPT,
				"1",
				"chat:room:global:messages",
				"7",
				member(7, "hi"),
				"100",
				"2026-12-29T20:00:00.000Z",
				"86400000",
			],
		]);
		expect(CHAT_ROOM_APPEND_SCRIPT).toContain("ZREMRANGEBYRANK");
		expect(CHAT_ROOM_APPEND_SCRIPT).toContain("PEXPIRE");
	});

	it("reads every message oldest first and skips members it cannot read", async () => {
		const { send, store } = client({
			ZRANGE: [member(1), "{broken", JSON.stringify({ id: 3 }), member(4)],
		});

		const messages = await store.all("side");

		expect(messages.map((message) => message.id)).toEqual([1, 4]);
		expect(messages[0]).toEqual({ id: 1, author, body: "message 1", createdAt: at });
		expect(send.mock.calls[0]).toEqual(["ZRANGE", ["chat:room:side:messages", "0", "-1"]]);
	});

	it("removes a message by its id score and says whether it was there", async () => {
		const held = client({ ZREMRANGEBYSCORE: 1 });
		const gone = client({ ZREMRANGEBYSCORE: 0 });

		expect(await held.store.remove("global", 5)).toBe(true);
		expect(await gone.store.remove("global", 5)).toBe(false);
		expect(held.send.mock.calls[0]).toEqual([
			"ZREMRANGEBYSCORE",
			["chat:room:global:messages", "5", "5"],
		]);
	});

	it("reads the last id from the room's counter, 0 when it is missing", async () => {
		const held = client({ GET: "42" });

		expect(await held.store.lastId("global")).toBe(42);
		expect(await client({}).store.lastId("global")).toBe(0);
		expect(held.send.mock.calls[0]).toEqual(["GET", ["chat:room:global:seq"]]);
	});

	it("finds a message by its id score, or nothing", async () => {
		const held = client({ ZRANGEBYSCORE: [member(5)] });

		expect((await held.store.find("global", 5))?.id).toBe(5);
		expect(await client({ ZRANGEBYSCORE: [] }).store.find("global", 5)).toBeNull();
		expect(held.send.mock.calls[0]).toEqual([
			"ZRANGEBYSCORE",
			["chat:room:global:messages", "5", "5"],
		]);
	});
});
