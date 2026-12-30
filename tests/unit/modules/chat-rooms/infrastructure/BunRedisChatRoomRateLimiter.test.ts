import { describe, expect, it, mock } from "bun:test";
import type { RedisClient } from "bun";

import {
	BunRedisChatRoomRateLimiter,
	CHAT_ROOM_RATE_SCRIPT,
} from "../../../../../src/modules/chat-rooms/infrastructure/BunRedisChatRoomRateLimiter";

function client(reply: unknown) {
	const send = mock(async (_command: string, _args: string[]) => reply);
	return { send, limiter: new BunRedisChatRoomRateLimiter({ send } as unknown as RedisClient) };
}

describe("BunRedisChatRoomRateLimiter", () => {
	it("counts on one key per account and room with a 10 second window", async () => {
		const { send, limiter } = client(1);

		await limiter.consume("global", "u-1");

		expect(send.mock.calls[0]).toEqual([
			"EVAL",
			[CHAT_ROOM_RATE_SCRIPT, "1", "chat:room:global:rate:u-1", "10"],
		]);
	});

	it("allows five messages in the window and refuses the sixth", async () => {
		expect(await client(5).limiter.consume("global", "u-1")).toBe(true);
		expect(await client(6).limiter.consume("global", "u-1")).toBe(false);
	});

	it("fails loudly on a reply that is not a count", async () => {
		await expect(client("OK").limiter.consume("global", "u-1")).rejects.toThrow(
			"Unexpected chat rate reply",
		);
	});
});
