import { NotFoundError } from "../../../shared/errors/NotFoundError";
import type { ChatRoomMessageView, ChatRooms, ChatRoomStore } from "../domain/ChatRoom";
import { isLive } from "../domain/ChatRoomMessage";
import { toChatRoomMessageView } from "./ChatRoomWriterCheck";

export type GetChatRoomReplayInput = {
	room: string;
	/** The last message id the reader holds; null when it asks for live events only. */
	afterId: number | null;
	now: Date;
};

export type ChatRoomReplay = {
	/** Live messages after `afterId`, oldest first. */
	messages: ChatRoomMessageView[];
	/** The reader may have missed messages the room no longer has: reload the history. */
	truncated: boolean;
};

/** What a reconnecting stream missed. Also what tells a stream its room does not exist. */
export class GetChatRoomReplay {
	constructor(
		private readonly rooms: Pick<ChatRooms, "find">,
		private readonly store: Pick<ChatRoomStore, "all" | "lastId">,
	) {}

	async run(input: GetChatRoomReplayInput): Promise<ChatRoomReplay> {
		if (!this.rooms.find(input.room)) throw new NotFoundError(`Chat room ${input.room} not found`);
		const { afterId } = input;
		if (afterId === null) return { messages: [], truncated: false };
		const [kept, lastId] = await Promise.all([
			this.store.all(input.room),
			this.store.lastId(input.room),
		]);
		// A cursor past the counter means Redis lost it and ids started over: everything the
		// reader holds is stale.
		if (afterId > lastId) return { messages: [], truncated: true };
		const live = kept.filter((message) => isLive(message, input.now));
		const after = live.filter((message) => message.id > afterId);
		// Messages between the cursor and the oldest one kept were trimmed, expired or removed;
		// only a reload tells the reader which.
		const oldest = live[0]?.id ?? lastId + 1;
		if (afterId < oldest - 1) return { messages: [], truncated: true };
		return { messages: after.map(toChatRoomMessageView), truncated: false };
	}
}
