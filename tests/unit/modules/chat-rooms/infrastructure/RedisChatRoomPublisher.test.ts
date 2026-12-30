import { describe, expect, it, mock } from "bun:test";

import { RedisChatRoomPublisher } from "../../../../../src/modules/chat-rooms/infrastructure/RedisChatRoomPublisher";

describe("RedisChatRoomPublisher", () => {
	it("publishes every event as JSON on the one channel of all rooms", async () => {
		const publish = mock(async (_channel: string, _message: string) => 1);
		const publisher = new RedisChatRoomPublisher({ publish } as never);

		await publisher.publish({ type: "deleted", room: "global", id: 3 });

		expect(publish.mock.calls[0]).toEqual([
			"chat:rooms",
			'{"type":"deleted","room":"global","id":3}',
		]);
	});
});
