import { NotFoundError } from "../../../shared/errors/NotFoundError";
import { UnprocessableError } from "../../../shared/errors/UnprocessableError";
import type { Logger } from "../../../shared/logger/domain/Logger";
import {
	CHAT_ROOM_REMOVE_AT_REPORTS,
	type ChatRoomPublisher,
	type ChatRoomReportRepository,
	type ChatRooms,
	type ChatRoomStore,
} from "../domain/ChatRoom";
import { isLive } from "../domain/ChatRoomMessage";
import { errorMessage } from "./ChatRoomWriterCheck";

export type ReportChatRoomMessageInput = {
	room: string;
	messageId: number;
	reporterId: string;
	now: Date;
};

/**
 * An account reports a message. The report keeps a copy of it, because the message expires
 * within the day. Once enough distinct accounts reported it, the message leaves the room
 * for everyone; the copies stay for an admin.
 */
export class ReportChatRoomMessage {
	constructor(
		private readonly rooms: Pick<ChatRooms, "find">,
		private readonly store: Pick<ChatRoomStore, "find" | "remove">,
		private readonly reports: Pick<ChatRoomReportRepository, "add" | "countReporters">,
		private readonly publisher: ChatRoomPublisher,
		private readonly logger: Pick<Logger, "error" | "info">,
	) {}

	async run(input: ReportChatRoomMessageInput): Promise<void> {
		const { room } = input;
		if (!this.rooms.find(room)) throw new NotFoundError(`Chat room ${room} not found`);
		const message = await this.store.find(room, input.messageId);
		if (!message || !isLive(message, input.now)) {
			throw new NotFoundError(`Chat message ${input.messageId} not found`);
		}
		if (message.author.userId === input.reporterId) {
			throw new UnprocessableError("You cannot report your own message");
		}

		await this.reports.add({
			room,
			messageId: message.id,
			messageAt: message.createdAt,
			body: message.body,
			authorId: message.author.userId,
			reporterId: input.reporterId,
			createdAt: input.now,
		});
		this.logger.info(
			`Chat room ${room}: message ${message.id} by ${message.author.userId} reported by ${input.reporterId}`,
		);

		const reporters = await this.reports.countReporters(room, message.id, message.createdAt);
		if (reporters < CHAT_ROOM_REMOVE_AT_REPORTS) return;
		// Two reports landing together both reach the threshold; only one removes.
		if (!(await this.store.remove(room, message.id))) return;
		this.logger.info(`Chat room ${room}: message ${message.id} removed after ${reporters} reports`);
		try {
			await this.publisher.publish({ type: "deleted", room, id: message.id });
		} catch (error) {
			this.logger.error(
				`Chat room ${room} could not publish the removal of ${message.id}: ${errorMessage(error)}`,
			);
		}
	}
}
