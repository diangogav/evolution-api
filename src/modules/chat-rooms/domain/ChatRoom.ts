import type { VerificationFacts } from "../../user";
import type { ChatRoomMessage, NewChatRoomMessage } from "./ChatRoomMessage";

export const CHAT_ROOM_RATE_MAX_MESSAGES = 5;
export const CHAT_ROOM_RATE_WINDOW_SECONDS = 10;

/** Room keys travel in URLs and Redis keys. */
export const CHAT_ROOM_KEY_PATTERN = "^[a-z0-9-]{1,32}$";

/** The one writer status every room shares; any other value says why the account cannot write. */
export const CHAT_ROOM_WRITER_ALLOWED = "allowed";

/** What a room needs to know about an account; read from the shared users table. */
export type ChatRoomAccount = {
	username: string;
	admin: boolean;
	verification: VerificationFacts;
};

/**
 * A room is its key plus its own rule for who writes. Reading is the same for every
 * room: any signed-in account that is not banned.
 */
export type ChatRoom = {
	key: string;
	/** CHAT_ROOM_WRITER_ALLOWED, or a short reason clients map to a notice. */
	writer(userId: string, account: ChatRoomAccount): Promise<string>;
};

/** The rooms this process serves. */
export class ChatRooms {
	private readonly byKey: Map<string, ChatRoom>;

	constructor(rooms: readonly ChatRoom[]) {
		this.byKey = new Map(rooms.map((room) => [room.key, room]));
	}

	find(key: string): ChatRoom | null {
		return this.byKey.get(key) ?? null;
	}
}

/**
 * The messages of every room. Implementations may drop messages older than a day or
 * beyond the last 100 at any time; readers still filter by age, since a store only
 * trims on write.
 */
export interface ChatRoomStore {
	/** Stores the message with the room's next id. */
	append(room: string, message: NewChatRoomMessage): Promise<ChatRoomMessage>;
	/** Every kept message of the room, oldest first. */
	all(room: string): Promise<ChatRoomMessage[]>;
	/** Takes a message out of the room. True only for the call that removed it. */
	remove(room: string, id: number): Promise<boolean>;
	/** The highest id the room handed out so far; 0 when none (or the counter was lost). */
	lastId(room: string): Promise<number>;
}

/** A message as players see it. */
export type ChatRoomMessageView = {
	id: number;
	author: { userId: string; username: string; admin: boolean };
	body: string;
	createdAt: string;
};

/** `deleted`: the message left the room before its time. */
export type ChatRoomEvent =
	| { type: "message"; room: string; message: ChatRoomMessageView }
	| { type: "deleted"; room: string; id: number };

/**
 * Pushes events to every API instance holding a stream. Best effort: a lost event reaches
 * readers on their next history load.
 */
export interface ChatRoomPublisher {
	publish(event: ChatRoomEvent): Promise<void>;
}

/**
 * Counts messages per account and room in a fixed window of
 * CHAT_ROOM_RATE_WINDOW_SECONDS; consume() records one attempt and answers whether it
 * stays within CHAT_ROOM_RATE_MAX_MESSAGES.
 */
export interface ChatRoomRateLimiter {
	consume(room: string, userId: string): Promise<boolean>;
}

export interface ChatRoomAccounts {
	find(userId: string): Promise<ChatRoomAccount | null>;
}
