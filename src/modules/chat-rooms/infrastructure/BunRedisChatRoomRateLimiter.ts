import type { RedisClient } from "bun";

import {
	CHAT_ROOM_RATE_MAX_MESSAGES,
	CHAT_ROOM_RATE_WINDOW_SECONDS,
	type ChatRoomRateLimiter,
} from "../domain/ChatRoom";

export const chatRoomRateKey = (room: string, userId: string) => `chat:room:${room}:rate:${userId}`;

// INCR and the first-hit EXPIRE run as one script: a counter left without a TTL by a
// failure between the two commands would mute the player for good.
export const CHAT_ROOM_RATE_SCRIPT = `local count = redis.call('INCR', KEYS[1])
if count == 1 then redis.call('EXPIRE', KEYS[1], ARGV[1]) end
return count`;

export class BunRedisChatRoomRateLimiter implements ChatRoomRateLimiter {
	constructor(private readonly client: Pick<RedisClient, "send">) {}

	async consume(room: string, userId: string): Promise<boolean> {
		const key = chatRoomRateKey(room, userId);
		const reply = await this.client.send("EVAL", [
			CHAT_ROOM_RATE_SCRIPT,
			"1",
			key,
			String(CHAT_ROOM_RATE_WINDOW_SECONDS),
		]);
		if (typeof reply !== "number") {
			throw new Error(`Unexpected chat rate reply for ${key}: ${String(reply)}`);
		}
		return reply <= CHAT_ROOM_RATE_MAX_MESSAGES;
	}
}
