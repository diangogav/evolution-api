import type { VerificationFacts } from "../../user";
import type { ChatRoomMessage, NewChatRoomMessage } from "./ChatRoomMessage";

export const CHAT_ROOM_RATE_MAX_MESSAGES = 5;
export const CHAT_ROOM_RATE_WINDOW_SECONDS = 10;
/** Distinct accounts whose reports take a message out of its room for everyone. */
export const CHAT_ROOM_REMOVE_AT_REPORTS = 3;
/** Reports an admin reads per page, at most. */
export const CHAT_ROOM_REPORTS_PAGE_SIZE = 50;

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
	find(room: string, id: number): Promise<ChatRoomMessage | null>;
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

/**
 * A report keeps a copy of the message, since the message itself is gone within the day
 * and moderators may look later.
 */
export type ChatRoomReport = {
	room: string;
	messageId: number;
	messageAt: Date;
	body: string;
	authorId: string;
	reporterId: string;
	createdAt: Date;
};

/** A stored report as an admin reads it, with the names the accounts hold today. */
export type ChatRoomReportView = {
	id: number;
	room: string;
	messageId: number;
	messageAt: string;
	body: string;
	author: { userId: string; username: string };
	reporter: { userId: string; username: string };
	createdAt: string;
};

export type ChatRoomReportPage = {
	/** Only this room; every room when absent. */
	room?: string;
	/** Only reports with a lower id: the last id of the previous page. */
	before?: number;
	limit: number;
};

export interface ChatRoomReportRepository {
	/** Records the report; an account reporting the same message again changes nothing. */
	add(report: ChatRoomReport): Promise<void>;
	/**
	 * Distinct accounts that reported the message. The message's time is part of its key:
	 * the id counter lives in Redis and starts over if Redis loses it.
	 */
	countReporters(room: string, messageId: number, messageAt: Date): Promise<number>;
	/** Newest first. */
	list(page: ChatRoomReportPage): Promise<ChatRoomReportView[]>;
}
