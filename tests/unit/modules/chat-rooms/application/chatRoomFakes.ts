import { ChatRoomWriterCheck } from "../../../../../src/modules/chat-rooms/application/ChatRoomWriterCheck";
import {
	CHAT_ROOM_RATE_MAX_MESSAGES,
	type ChatRoomAccount,
	type ChatRoomRateLimiter,
	ChatRooms,
	type ChatRoomStore,
} from "../../../../../src/modules/chat-rooms/domain/ChatRoom";
import {
	CHAT_ROOM_KEPT_MESSAGES,
	type ChatRoomMessage,
	type NewChatRoomMessage,
} from "../../../../../src/modules/chat-rooms/domain/ChatRoomMessage";
import { globalChatRoom } from "../../../../../src/modules/chat-rooms/domain/GlobalChatRoom";

export const NOW = new Date("2026-12-30T20:00:00.000Z");
export const minutesAfter = (minutes: number) => new Date(NOW.getTime() + minutes * 60_000);

/** Keeps the last CHAT_ROOM_KEPT_MESSAGES per room like the Redis store; expiry is left to the readers, as the port says. */
export class FakeChatRoomStore implements ChatRoomStore {
	private readonly rooms = new Map<string, ChatRoomMessage[]>();
	private readonly counters = new Map<string, number>();

	async append(room: string, message: NewChatRoomMessage): Promise<ChatRoomMessage> {
		const id = (this.counters.get(room) ?? 0) + 1;
		this.counters.set(room, id);
		const stored = { id, ...message };
		this.rooms.set(room, [...(await this.all(room)), stored].slice(-CHAT_ROOM_KEPT_MESSAGES));
		return stored;
	}

	async all(room: string) {
		return [...(this.rooms.get(room) ?? [])];
	}

	async remove(room: string, id: number) {
		const before = await this.all(room);
		const after = before.filter((message) => message.id !== id);
		this.rooms.set(room, after);
		return after.length < before.length;
	}
}

/** A fixed window the test resets by hand, standing in for the Redis TTL. */
export class FakeRateLimiter implements ChatRoomRateLimiter {
	counts = new Map<string, number>();

	async consume(room: string, userId: string) {
		const key = `${room}:${userId}`;
		const count = (this.counts.get(key) ?? 0) + 1;
		this.counts.set(key, count);
		return count <= CHAT_ROOM_RATE_MAX_MESSAGES;
	}

	windowEnds() {
		this.counts.clear();
	}
}

export const verified = (username: string, admin = false): ChatRoomAccount => ({
	username,
	admin,
	verification: { emailVerifiedAt: NOW, discordId: null, createdAt: NOW },
});

export const unverified = (username: string): ChatRoomAccount => ({
	username,
	admin: false,
	verification: { emailVerifiedAt: null, discordId: null, createdAt: NOW },
});

export function chatRoomWorld() {
	const accounts = new Map<string, ChatRoomAccount>();
	const rooms = new ChatRooms([
		globalChatRoom({ cutoff: null }),
		{ key: "side", writer: async () => "allowed" },
	]);
	const writers = new ChatRoomWriterCheck(rooms, {
		find: async (userId) => accounts.get(userId) ?? null,
	});
	const logs: string[] = [];
	return {
		accounts,
		rooms,
		writers,
		store: new FakeChatRoomStore(),
		limiter: new FakeRateLimiter(),
		logs,
		logger: { info: (message: unknown) => logs.push(String(message)) },
	};
}
