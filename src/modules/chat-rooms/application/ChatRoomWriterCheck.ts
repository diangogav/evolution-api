import { AuthenticationError } from "../../../shared/errors/AuthenticationError";
import { NotFoundError } from "../../../shared/errors/NotFoundError";
import type {
	ChatRoomAccount,
	ChatRoomAccounts,
	ChatRoomMessageView,
	ChatRooms,
} from "../domain/ChatRoom";
import type { ChatRoomMessage } from "../domain/ChatRoomMessage";

export function toChatRoomMessageView(message: ChatRoomMessage): ChatRoomMessageView {
	return {
		id: message.id,
		author: { ...message.author },
		body: message.body,
		createdAt: message.createdAt.toISOString(),
	};
}

export function errorMessage(error: unknown): string {
	return error instanceof Error ? error.message : String(error);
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
