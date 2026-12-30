/** Code points, so an emoji counts once, as players count it. */
export const CHAT_ROOM_BODY_MAX_LENGTH = 200;
/** A room forgets: a message is gone this long after it was written. */
export const CHAT_ROOM_TTL_MS = 24 * 60 * 60 * 1000;
/** Messages a room keeps at most; older ones drop off as new ones arrive. */
export const CHAT_ROOM_KEPT_MESSAGES = 100;

const CONTROL_CHARACTER = /\p{Cc}/u;
// Links are refused outright: a room is public, unmoderated between reports, and a link
// is the usual payload of scams and shock content.
const LINK = /https?:\/\/|www\./i;

export class InvalidChatRoomBody extends Error {
	constructor(message: string) {
		super(message);
		this.name = "InvalidChatRoomBody";
	}
}

export type ChatRoomAuthor = { userId: string; username: string; admin: boolean };

/**
 * A message of a chat room. It lives only in Redis: the id comes from a counter there.
 * The author's name and role are copied in when it is written, since nothing outlives
 * the day that would need them read again.
 */
export type ChatRoomMessage = {
	id: number;
	author: ChatRoomAuthor;
	body: string;
	createdAt: Date;
};

export type NewChatRoomMessage = Omit<ChatRoomMessage, "id">;

/** Validates a body and returns it trimmed: one line of 1 to 200 characters, no links. */
export function chatRoomBody(raw: string): string {
	// Checked on the raw input too: trimming would silently drop a trailing newline.
	if (CONTROL_CHARACTER.test(raw)) {
		throw new InvalidChatRoomBody("Chat messages cannot contain control characters");
	}
	const body = raw.trim();
	const length = [...body].length;
	if (length === 0) throw new InvalidChatRoomBody("Chat message cannot be empty");
	if (length > CHAT_ROOM_BODY_MAX_LENGTH) {
		throw new InvalidChatRoomBody(
			`Chat message cannot exceed ${CHAT_ROOM_BODY_MAX_LENGTH} characters`,
		);
	}
	if (LINK.test(body)) throw new InvalidChatRoomBody("Links are not allowed in chat messages");
	return body;
}

/** Still in the room: written less than CHAT_ROOM_TTL_MS before `now`. */
export function isLive(message: Pick<ChatRoomMessage, "createdAt">, now: Date): boolean {
	return now.getTime() - message.createdAt.getTime() < CHAT_ROOM_TTL_MS;
}
