import { t } from "elysia";

import { CHAT_ROOM_KEY_PATTERN } from "../domain/ChatRoom";
import { CHAT_ROOM_BODY_MAX_LENGTH } from "../domain/ChatRoomMessage";

export const ChatRoomParamsSchema = t.Object({
	room: t.String({ pattern: CHAT_ROOM_KEY_PATTERN, description: "Room key, e.g. `global`" }),
});

export const ChatRoomMessageParamsSchema = t.Object({
	room: t.String({ pattern: CHAT_ROOM_KEY_PATTERN, description: "Room key, e.g. `global`" }),
	id: t.Integer({ minimum: 1 }),
});

export const ChatRoomMessageSchema = t.Object({
	id: t.Integer({ description: "Strictly increasing within the room; also the SSE event id" }),
	author: t.Object({
		userId: t.String(),
		username: t.String(),
		admin: t.Boolean({ description: "The author held the admin role when writing" }),
	}),
	body: t.String(),
	createdAt: t.String({ format: "date-time" }),
});

export const ChatRoomHistorySchema = t.Object({
	messages: t.Array(ChatRoomMessageSchema, {
		description: "The last 24 hours of the room, at most 100, oldest first",
	}),
	writer: t.String({
		description:
			"`allowed`, or why the caller cannot write. In `global`: `unverified` (no confirmed email, Discord link or old enough account)",
	}),
});

export const PostChatRoomBodySchema = t.Object({
	body: t.String({
		maxLength: CHAT_ROOM_BODY_MAX_LENGTH,
		description: "1-200 characters after trimming, no control characters, no links",
	}),
});
