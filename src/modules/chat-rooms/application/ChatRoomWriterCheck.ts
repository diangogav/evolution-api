import { AuthenticationError } from "../../../shared/errors/AuthenticationError";
import { NotFoundError } from "../../../shared/errors/NotFoundError";
import type { ChatRoomAccount, ChatRoomAccounts, ChatRooms } from "../domain/ChatRoom";
import type { ChatRoomMessage } from "../domain/ChatRoomMessage";

/** A message as players see it. */
export type ChatRoomMessageView = {
	id: number;
	author: { userId: string; username: string; admin: boolean };
	body: string;
	createdAt: string;
};

export function toChatRoomMessageView(message: ChatRoomMessage): ChatRoomMessageView {
	return {
		id: message.id,
		author: { ...message.author },
		body: message.body,
		createdAt: message.createdAt.toISOString(),
	};
}

/** Resolves a room and what its rule says about the caller. */
export class ChatRoomWriterCheck {
	constructor(
		private readonly rooms: Pick<ChatRooms, "find">,
		private readonly accounts: ChatRoomAccounts,
	) {}

	async check(
		roomKey: string,
		userId: string,
	): Promise<{ writer: string; account: ChatRoomAccount }> {
		const room = this.rooms.find(roomKey);
		if (!room) throw new NotFoundError(`Chat room ${roomKey} not found`);
		const account = await this.accounts.find(userId);
		// A token that outlived its account.
		if (!account) throw new AuthenticationError("Account not found");
		return { writer: await room.writer(userId, account), account };
	}
}
