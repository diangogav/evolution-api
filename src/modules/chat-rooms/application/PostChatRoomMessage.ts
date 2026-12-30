import { ForbiddenError } from "../../../shared/errors/ForbiddenError";
import { TooManyRequestsError } from "../../../shared/errors/TooManyRequestsError";
import { UnprocessableError } from "../../../shared/errors/UnprocessableError";
import {
	CHAT_ROOM_WRITER_ALLOWED,
	type ChatRoomRateLimiter,
	type ChatRoomStore,
} from "../domain/ChatRoom";
import { chatRoomBody, InvalidChatRoomBody } from "../domain/ChatRoomMessage";
import {
	type ChatRoomMessageView,
	type ChatRoomWriterCheck,
	toChatRoomMessageView,
} from "./ChatRoomWriterCheck";

export type PostChatRoomMessageInput = { room: string; userId: string; body: string; now: Date };

/**
 * Writes a message in a room. The body is validated before the rate limit is consumed,
 * so a refused message costs no quota.
 */
export class PostChatRoomMessage {
	constructor(
		private readonly writers: Pick<ChatRoomWriterCheck, "check">,
		private readonly store: Pick<ChatRoomStore, "append">,
		private readonly rateLimiter: ChatRoomRateLimiter,
	) {}

	async run(input: PostChatRoomMessageInput): Promise<ChatRoomMessageView> {
		const { writer, account } = await this.writers.check(input.room, input.userId);
		if (writer !== CHAT_ROOM_WRITER_ALLOWED) {
			throw new ForbiddenError(`Cannot write in this chat room: ${writer}`);
		}
		const body = validBody(input.body);
		if (!(await this.rateLimiter.consume(input.room, input.userId))) {
			throw new TooManyRequestsError("Too many chat messages, slow down");
		}

		const stored = await this.store.append(input.room, {
			author: { userId: input.userId, username: account.username, admin: account.admin },
			body,
			createdAt: input.now,
		});
		return toChatRoomMessageView(stored);
	}
}

function validBody(raw: string): string {
	try {
		return chatRoomBody(raw);
	} catch (error) {
		if (error instanceof InvalidChatRoomBody) throw new UnprocessableError(error.message);
		throw error;
	}
}
