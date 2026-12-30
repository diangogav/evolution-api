import { NotFoundError } from "../../../shared/errors/NotFoundError";
import type { Logger } from "../../../shared/logger/domain/Logger";
import type { ChatRoomPublisher, ChatRooms, ChatRoomStore } from "../domain/ChatRoom";
import { errorMessage } from "./ChatRoomWriterCheck";

export type DeleteChatRoomMessageInput = { room: string; messageId: number; adminUserId: string };

/** An admin takes a message out of a room and every open stream of the room drops it. */
export class DeleteChatRoomMessage {
	constructor(
		private readonly rooms: Pick<ChatRooms, "find">,
		private readonly store: Pick<ChatRoomStore, "remove">,
		private readonly publisher: ChatRoomPublisher,
		private readonly logger: Pick<Logger, "error" | "info">,
	) {}

	async run(input: DeleteChatRoomMessageInput): Promise<void> {
		if (!this.rooms.find(input.room)) throw new NotFoundError(`Chat room ${input.room} not found`);
		if (!(await this.store.remove(input.room, input.messageId))) {
			throw new NotFoundError(`Chat message ${input.messageId} not found`);
		}
		this.logger.info(
			`Chat room ${input.room}: message ${input.messageId} deleted by admin ${input.adminUserId}`,
		);
		try {
			await this.publisher.publish({ type: "deleted", room: input.room, id: input.messageId });
		} catch (error) {
			this.logger.error(
				`Chat room ${input.room} could not publish the deletion of ${input.messageId}: ${errorMessage(error)}`,
			);
		}
	}
}
