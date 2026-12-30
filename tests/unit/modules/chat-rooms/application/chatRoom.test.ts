import { describe, expect, it } from "bun:test";

import { DeleteChatRoomMessage } from "../../../../../src/modules/chat-rooms/application/DeleteChatRoomMessage";
import { GetChatRoomHistory } from "../../../../../src/modules/chat-rooms/application/GetChatRoomHistory";
import { PostChatRoomMessage } from "../../../../../src/modules/chat-rooms/application/PostChatRoomMessage";
import { CHAT_ROOM_RATE_MAX_MESSAGES } from "../../../../../src/modules/chat-rooms/domain/ChatRoom";
import { CHAT_ROOM_KEPT_MESSAGES } from "../../../../../src/modules/chat-rooms/domain/ChatRoomMessage";
import { AuthenticationError } from "../../../../../src/shared/errors/AuthenticationError";
import { ForbiddenError } from "../../../../../src/shared/errors/ForbiddenError";
import { NotFoundError } from "../../../../../src/shared/errors/NotFoundError";
import { TooManyRequestsError } from "../../../../../src/shared/errors/TooManyRequestsError";
import { UnprocessableError } from "../../../../../src/shared/errors/UnprocessableError";
import { chatRoomWorld, minutesAfter, NOW, unverified, verified } from "./chatRoomFakes";

function build() {
	const world = chatRoomWorld();
	world.accounts.set("u-1", verified("Jaden"));
	world.accounts.set("u-2", unverified("Syrus"));
	world.accounts.set("admin", verified("Crowler", true));
	return {
		...world,
		history: new GetChatRoomHistory(world.store, world.writers),
		post: new PostChatRoomMessage(world.writers, world.store, world.limiter),
		remove: new DeleteChatRoomMessage(world.rooms, world.store, world.logger),
	};
}

const say = (app: ReturnType<typeof build>, body: string, now = NOW, room = "global") =>
	app.post.run({ room, userId: "u-1", body, now });

describe("PostChatRoomMessage", () => {
	it("stores the trimmed message with the author's name and role", async () => {
		const app = build();

		const view = await app.post.run({ room: "global", userId: "admin", body: " hi ", now: NOW });

		expect(view).toEqual({
			id: 1,
			author: { userId: "admin", username: "Crowler", admin: true },
			body: "hi",
			createdAt: NOW.toISOString(),
		});
	});

	it("refuses an unverified account in the global room, with the reason", async () => {
		const app = build();

		const attempt = app.post.run({ room: "global", userId: "u-2", body: "hi", now: NOW });

		await expect(attempt).rejects.toThrow(ForbiddenError);
		await expect(attempt).rejects.toThrow("unverified");
	});

	it("lets each room decide who writes", async () => {
		const app = build();

		const view = await app.post.run({ room: "side", userId: "u-2", body: "hi", now: NOW });

		expect(view.author.username).toBe("Syrus");
	});

	it("answers not found for an unknown room and unauthenticated for a missing account", async () => {
		const app = build();

		await expect(say(app, "hi", NOW, "nowhere")).rejects.toThrow(NotFoundError);
		await expect(
			app.post.run({ room: "global", userId: "ghost", body: "hi", now: NOW }),
		).rejects.toThrow(AuthenticationError);
	});

	it("refuses a bad body without spending the rate limit", async () => {
		const app = build();

		await expect(say(app, "see https://example.com")).rejects.toThrow(UnprocessableError);

		expect(app.limiter.counts.size).toBe(0);
	});

	it("stops the sixth message of a window and counts each room apart", async () => {
		const app = build();
		for (let index = 0; index < CHAT_ROOM_RATE_MAX_MESSAGES; index += 1) {
			await say(app, `message ${index}`);
		}

		await expect(say(app, "one more")).rejects.toThrow(TooManyRequestsError);
		expect((await say(app, "elsewhere", NOW, "side")).id).toBe(1);

		app.limiter.windowEnds();
		expect((await say(app, "again")).id).toBe(CHAT_ROOM_RATE_MAX_MESSAGES + 1);
	});
});

describe("GetChatRoomHistory", () => {
	it("returns the room oldest first with whether the caller may write", async () => {
		const app = build();
		await say(app, "first");
		await say(app, "second", minutesAfter(1));
		await say(app, "other room", NOW, "side");

		const mine = await app.history.run({ room: "global", userId: "u-1", now: minutesAfter(2) });
		const theirs = await app.history.run({ room: "global", userId: "u-2", now: minutesAfter(2) });

		expect(mine.messages.map((message) => message.body)).toEqual(["first", "second"]);
		expect(mine.writer).toBe("allowed");
		expect(theirs.writer).toBe("unverified");
		expect(theirs.messages).toHaveLength(2);
	});

	it("leaves out messages older than a day even when the store still holds them", async () => {
		const app = build();
		await say(app, "old");
		await say(app, "fresh", minutesAfter(60));

		const { messages } = await app.history.run({
			room: "global",
			userId: "u-1",
			now: minutesAfter(24 * 60),
		});

		expect(messages.map((message) => message.body)).toEqual(["fresh"]);
	});

	it("keeps only the last hundred", async () => {
		const app = build();
		for (let index = 0; index < CHAT_ROOM_KEPT_MESSAGES + 5; index += 1) {
			if (index % CHAT_ROOM_RATE_MAX_MESSAGES === 0) app.limiter.windowEnds();
			await say(app, `message ${index}`);
		}

		const { messages } = await app.history.run({ room: "global", userId: "u-1", now: NOW });

		expect(messages).toHaveLength(CHAT_ROOM_KEPT_MESSAGES);
		expect(messages[0]?.body).toBe("message 5");
	});

	it("answers not found for an unknown room", async () => {
		const app = build();

		await expect(app.history.run({ room: "nowhere", userId: "u-1", now: NOW })).rejects.toThrow(
			NotFoundError,
		);
	});
});

describe("DeleteChatRoomMessage", () => {
	it("takes the message out of its room only, and says who did it", async () => {
		const app = build();
		await say(app, "bad");
		await say(app, "kept", NOW, "side");

		await app.remove.run({ room: "global", messageId: 1, adminUserId: "admin" });

		expect(await app.store.all("global")).toHaveLength(0);
		expect(await app.store.all("side")).toHaveLength(1);
		expect(app.logs).toEqual(["Chat room global: message 1 deleted by admin admin"]);
	});

	it("answers not found for a message already gone and for an unknown room", async () => {
		const app = build();

		await expect(
			app.remove.run({ room: "global", messageId: 9, adminUserId: "admin" }),
		).rejects.toThrow(NotFoundError);
		await expect(
			app.remove.run({ room: "nowhere", messageId: 1, adminUserId: "admin" }),
		).rejects.toThrow(NotFoundError);
	});
});
