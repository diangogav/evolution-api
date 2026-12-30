import type { ChatRoomStore } from "../domain/ChatRoom";
import { isLive } from "../domain/ChatRoomMessage";
import {
	type ChatRoomMessageView,
	type ChatRoomWriterCheck,
	toChatRoomMessageView,
} from "./ChatRoomWriterCheck";

export type GetChatRoomHistoryInput = { room: string; userId: string; now: Date };

export type ChatRoomHistory = {
	/** The last day of the room, at most 100, oldest first. */
	messages: ChatRoomMessageView[];
	/** Whether the caller may write, or why not, so the client can say it before they try. */
	writer: string;
};

export class GetChatRoomHistory {
	constructor(
		private readonly store: Pick<ChatRoomStore, "all">,
		private readonly writers: Pick<ChatRoomWriterCheck, "check">,
	) {}

	async run(input: GetChatRoomHistoryInput): Promise<ChatRoomHistory> {
		// The check goes first: it is what answers 404 for an unknown room.
		const { writer } = await this.writers.check(input.room, input.userId);
		const messages = await this.store.all(input.room);
		return {
			messages: messages.filter((message) => isLive(message, input.now)).map(toChatRoomMessageView),
			writer,
		};
	}
}
