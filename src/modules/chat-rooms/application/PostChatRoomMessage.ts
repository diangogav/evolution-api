import { ForbiddenError } from "../../../shared/errors/ForbiddenError";
import { TooManyRequestsError } from "../../../shared/errors/TooManyRequestsError";
import { UnprocessableError } from "../../../shared/errors/UnprocessableError";
import type { Logger } from "../../../shared/logger/domain/Logger";
import {
	CHAT_ROOM_WRITER_ALLOWED,
	type ChatRoomMessageView,
	type ChatRoomPublisher,
	type ChatRoomRateLimiter,
	type ChatRoomStore,
} from "../domain/ChatRoom";
import { chatRoomBody, InvalidChatRoomBody } from "../domain/ChatRoomMessage";
import {
	type ChatRoomWriterCheck,
	errorMessage,
	toChatRoomMessageView,
} from "./ChatRoomWriterCheck";

export type PostChatRoomMessageInput = { room: string; userId: string; body: string; now: Date };

/**
 * Writes a message in a room, then fans it out. The body is validated before the rate
 * limit is consumed, so a refused message costs no quota. A failed publish is only logged:
 * readers see the message on their next history load.
 */
export class PostChatRoomMessage {
	constructor(
		private readonly writers: Pick<ChatRoomWriterCheck, "check">,
		private readonly store: Pick<ChatRoomStore, "append">,
		private readonly rateLimiter: ChatRoomRateLimiter,
		private readonly publisher: ChatRoomPublisher,
		private readonly logger: Pick<Logger, "error">,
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
		const view = toChatRoomMessageView(stored);
		try {
			await this.publisher.publish({ type: "message", room: input.room, message: view });
		} catch (error) {
			this.logger.error(
				`Chat room ${input.room} could not publish message ${stored.id}: ${errorMessage(error)}`,
			);
		}
		return view;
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
