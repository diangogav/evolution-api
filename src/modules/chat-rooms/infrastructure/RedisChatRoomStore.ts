import type { RedisClient } from "bun";

import type { ChatRoomStore } from "../domain/ChatRoom";
import {
	CHAT_ROOM_KEPT_MESSAGES,
	CHAT_ROOM_TTL_MS,
	type ChatRoomMessage,
	type NewChatRoomMessage,
} from "../domain/ChatRoomMessage";

/** Never expires, so a room's ids keep growing across quiet days and stream cursors stay valid. */
export const chatRoomSequenceKey = (room: string) => `chat:room:${room}:seq`;
/** A sorted set scored by message id, whose members are the messages as JSON. */
export const chatRoomMessagesKey = (room: string) => `chat:room:${room}:messages`;

// Adds the message and trims the room in one step: beyond the last N, and anything
// written before the cutoff. ISO-8601 UTC strings of one format sort like the instants
// they name, so the cutoff is compared as text. The key expires with its newest message,
// so a room nobody writes in empties itself without a sweeper.
export const CHAT_ROOM_APPEND_SCRIPT = `redis.call('ZADD', KEYS[1], ARGV[1], ARGV[2])
redis.call('ZREMRANGEBYRANK', KEYS[1], 0, -(tonumber(ARGV[3]) + 1))
for _, member in ipairs(redis.call('ZRANGE', KEYS[1], 0, -1)) do
  local ok, decoded = pcall(cjson.decode, member)
  if (not ok) or type(decoded) ~= 'table' or type(decoded.createdAt) ~= 'string' or decoded.createdAt < ARGV[4] then
    redis.call('ZREM', KEYS[1], member)
  end
end
redis.call('PEXPIRE', KEYS[1], ARGV[5])
return 1`;

type StoredMessage = {
	id: number;
	author: { userId: string; username: string; admin: boolean };
	body: string;
	createdAt: string;
};

export class RedisChatRoomStore implements ChatRoomStore {
	constructor(private readonly client: Pick<RedisClient, "send">) {}

	async append(room: string, message: NewChatRoomMessage): Promise<ChatRoomMessage> {
		const id = Number(await this.client.send("INCR", [chatRoomSequenceKey(room)]));
		const stored: ChatRoomMessage = { id, ...message };
		const cutoff = new Date(message.createdAt.getTime() - CHAT_ROOM_TTL_MS).toISOString();
		await this.client.send("EVAL", [
			CHAT_ROOM_APPEND_SCRIPT,
			"1",
			chatRoomMessagesKey(room),
			String(id),
			serialize(stored),
			String(CHAT_ROOM_KEPT_MESSAGES),
			cutoff,
			String(CHAT_ROOM_TTL_MS),
		]);
		return stored;
	}

	async all(room: string): Promise<ChatRoomMessage[]> {
		return parseAll(await this.client.send("ZRANGE", [chatRoomMessagesKey(room), "0", "-1"]));
	}

	async find(room: string, id: number): Promise<ChatRoomMessage | null> {
		const reply = await this.client.send("ZRANGEBYSCORE", [
			chatRoomMessagesKey(room),
			String(id),
			String(id),
		]);
		return parseAll(reply)[0] ?? null;
	}

	async remove(room: string, id: number): Promise<boolean> {
		const removed = await this.client.send("ZREMRANGEBYSCORE", [
			chatRoomMessagesKey(room),
			String(id),
			String(id),
		]);
		return Number(removed) > 0;
	}

	async lastId(room: string): Promise<number> {
		const reply = await this.client.send("GET", [chatRoomSequenceKey(room)]);
		const value = Number(reply ?? 0);
		return Number.isFinite(value) ? value : 0;
	}
}

function serialize(message: ChatRoomMessage): string {
	const stored: StoredMessage = {
		id: message.id,
		author: message.author,
		body: message.body,
		createdAt: message.createdAt.toISOString(),
	};
	return JSON.stringify(stored);
}

// A member that does not parse is skipped rather than failing the whole room.
function parseAll(reply: unknown): ChatRoomMessage[] {
	if (!Array.isArray(reply)) return [];
	return reply.flatMap((raw) => {
		const message = typeof raw === "string" ? parse(raw) : null;
		return message ? [message] : [];
	});
}

function parse(raw: string): ChatRoomMessage | null {
	let value: unknown;
	try {
		value = JSON.parse(raw);
	} catch {
		return null;
	}
	if (!isRecord(value) || !isRecord(value.author)) return null;
	const { id, body, createdAt, author } = value;
	if (
		typeof id !== "number" ||
		typeof body !== "string" ||
		typeof createdAt !== "string" ||
		typeof author.userId !== "string" ||
		typeof author.username !== "string" ||
		typeof author.admin !== "boolean"
	) {
		return null;
	}
	const at = new Date(createdAt);
	if (Number.isNaN(at.getTime())) return null;
	return {
		id,
		author: { userId: author.userId, username: author.username, admin: author.admin },
		body,
		createdAt: at,
	};
}

function isRecord(value: unknown): value is Record<string, unknown> {
	return typeof value === "object" && value !== null && !Array.isArray(value);
}
