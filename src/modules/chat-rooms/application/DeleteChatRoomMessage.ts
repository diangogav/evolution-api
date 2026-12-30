import { NotFoundError } from "../../../shared/errors/NotFoundError";
import type { Logger } from "../../../shared/logger/domain/Logger";
import type { ChatRooms, ChatRoomStore } from "../domain/ChatRoom";

export type DeleteChatRoomMessageInput = { room: string; messageId: number; adminUserId: string };

/** An admin takes a message out of a room. */
export class DeleteChatRoomMessage {
	constructor(
		private readonly rooms: Pick<ChatRooms, "find">,
		private readonly store: Pick<ChatRoomStore, "remove">,
		private readonly logger: Pick<Logger, "info">,
	) {}

	async run(input: DeleteChatRoomMessageInput): Promise<void> {
		if (!this.rooms.find(input.room)) throw new NotFoundError(`Chat room ${input.room} not found`);
		if (!(await this.store.remove(input.room, input.messageId))) {
			throw new NotFoundError(`Chat message ${input.messageId} not found`);
		}
		this.logger.info(
			`Chat room ${input.room}: message ${input.messageId} deleted by admin ${input.adminUserId}`,
		);
	}
}
