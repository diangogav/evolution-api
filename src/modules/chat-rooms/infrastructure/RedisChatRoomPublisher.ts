import type { RedisClient } from "bun";

import type { ChatRoomEvent, ChatRoomPublisher } from "../domain/ChatRoom";

/** One channel for every room: each event names its room. */
export const CHAT_ROOMS_CHANNEL = "chat:rooms";

/** Publishes on the shared client: publishing is an ordinary command, unlike subscribing. */
export class RedisChatRoomPublisher implements ChatRoomPublisher {
	constructor(private readonly client: Pick<RedisClient, "publish">) {}

	async publish(event: ChatRoomEvent): Promise<void> {
		await this.client.publish(CHAT_ROOMS_CHANNEL, JSON.stringify(event));
	}
}
