import { describe, expect, it } from "bun:test";

import { DeleteChatRoomMessage } from "../../../../../src/modules/chat-rooms/application/DeleteChatRoomMessage";
import { GetChatRoomReplay } from "../../../../../src/modules/chat-rooms/application/GetChatRoomReplay";
import { GetChatRoomHistory } from "../../../../../src/modules/chat-rooms/application/GetChatRoomHistory";
import { ListChatRoomReports } from "../../../../../src/modules/chat-rooms/application/ListChatRoomReports";
import { PostChatRoomMessage } from "../../../../../src/modules/chat-rooms/application/PostChatRoomMessage";
import { ReportChatRoomMessage } from "../../../../../src/modules/chat-rooms/application/ReportChatRoomMessage";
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
		post: new PostChatRoomMessage(
			world.writers,
			world.store,
			world.limiter,
			world.publisher,
			world.logger,
		),
		remove: new DeleteChatRoomMessage(world.rooms, world.store, world.publisher, world.logger),
		replay: new GetChatRoomReplay(world.rooms, world.store),
		report: new ReportChatRoomMessage(
			world.rooms,
			world.store,
			world.reports,
			world.publisher,
			world.logger,
		),
		list: new ListChatRoomReports(world.reports),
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
		expect(app.publisher.events).toEqual([{ type: "message", room: "global", message: view }]);
	});

	it("keeps the message when the fan-out fails, and logs it", async () => {
		const app = build();
		app.publisher.fail = true;

		const view = await say(app, "hi");

		expect(view.id).toBe(1);
		expect(await app.store.all("global")).toHaveLength(1);
		expect(app.logs.error[0]).toContain("could not publish message 1");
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
		expect(app.logs.info).toEqual(["Chat room global: message 1 deleted by admin admin"]);
		expect(app.publisher.events[app.publisher.events.length - 1]).toEqual({
			type: "deleted",
			room: "global",
			id: 1,
		});
	});

	it("still removes the message when the fan-out fails", async () => {
		const app = build();
		await say(app, "bad");
		app.publisher.fail = true;

		await app.remove.run({ room: "global", messageId: 1, adminUserId: "admin" });

		expect(await app.store.all("global")).toHaveLength(0);
		expect(app.logs.error[0]).toContain("could not publish the deletion of 1");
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

describe("GetChatRoomReplay", () => {
	const replay = (app: ReturnType<typeof build>, afterId: number | null, now = NOW) =>
		app.replay.run({ room: "global", afterId, now });

	it("returns what followed the cursor, oldest first, and nothing of other rooms", async () => {
		const app = build();
		for (const body of ["one", "two", "three"]) await say(app, body);
		await say(app, "elsewhere", NOW, "side");

		const { messages, truncated } = await replay(app, 1);

		expect(messages.map((message) => message.body)).toEqual(["two", "three"]);
		expect(truncated).toBe(false);
	});

	it("has nothing to replay without a cursor or at the newest message", async () => {
		const app = build();
		await say(app, "one");

		expect(await replay(app, null)).toEqual({ messages: [], truncated: false });
		expect(await replay(app, 1)).toEqual({ messages: [], truncated: false });
	});

	it("asks for a reload when messages after the cursor are gone", async () => {
		const app = build();
		for (const body of ["one", "two", "three"]) await say(app, body);
		await app.remove.run({ room: "global", messageId: 1, adminUserId: "admin" });
		await app.remove.run({ room: "global", messageId: 2, adminUserId: "admin" });

		expect(await replay(app, 0)).toEqual({ messages: [], truncated: true });
		expect((await replay(app, 2)).truncated).toBe(false);
	});

	it("asks for a reload when everything expired, and when the id counter started over", async () => {
		const app = build();
		await say(app, "one");
		await say(app, "two");

		expect((await replay(app, 1, minutesAfter(25 * 60))).truncated).toBe(true);
		app.store.loseCounter("global");
		expect(await replay(app, 2)).toEqual({ messages: [], truncated: true });
	});

	it("answers not found for an unknown room, cursor or not", async () => {
		const app = build();

		await expect(app.replay.run({ room: "nowhere", afterId: null, now: NOW })).rejects.toThrow(
			NotFoundError,
		);
	});
});

describe("ReportChatRoomMessage", () => {
	const report = (app: ReturnType<typeof build>, reporterId: string, now = NOW, room = "global") =>
		app.report.run({ room, messageId: 1, reporterId, now });

	it("copies the message into the report", async () => {
		const app = build();
		await say(app, "you are bad");

		await report(app, "r-1", minutesAfter(6));

		expect(app.reports.rows).toEqual([
			{
				room: "global",
				messageId: 1,
				messageAt: NOW,
				body: "you are bad",
				authorId: "u-1",
				reporterId: "r-1",
				createdAt: minutesAfter(6),
			},
		]);
		expect(await app.store.all("global")).toHaveLength(1);
	});

	it("removes the message for everyone at three distinct reporters, not before", async () => {
		const app = build();
		await say(app, "you are bad");

		await report(app, "r-1");
		await report(app, "r-1");
		await report(app, "r-2");
		expect(await app.store.all("global")).toHaveLength(1);
		expect(app.publisher.events.some((event) => event.type === "deleted")).toBe(false);

		await report(app, "r-3");
		expect(await app.store.all("global")).toHaveLength(0);
		expect(app.publisher.events[app.publisher.events.length - 1]).toEqual({
			type: "deleted",
			room: "global",
			id: 1,
		});
		expect(app.reports.rows).toHaveLength(3);
	});

	it("counts the reports of each room apart, though ids repeat across rooms", async () => {
		const app = build();
		await say(app, "bad here");
		await say(app, "fine there", NOW, "side");

		await report(app, "r-1");
		await report(app, "r-2");
		await report(app, "r-3", NOW, "side");

		expect(await app.store.all("global")).toHaveLength(1);
		expect(await app.store.all("side")).toHaveLength(1);
	});

	it("still removes the message when the fan-out fails", async () => {
		const app = build();
		await say(app, "you are bad");
		app.publisher.fail = true;

		for (const reporter of ["r-1", "r-2", "r-3"]) await report(app, reporter);

		expect(await app.store.all("global")).toHaveLength(0);
		expect(app.logs.error[0]).toContain("could not publish the removal of 1");
	});

	it("refuses an unknown room, a message that is gone or expired, and the author's own", async () => {
		const app = build();

		await expect(report(app, "r-1", NOW, "nowhere")).rejects.toThrow(NotFoundError);
		await expect(report(app, "r-1")).rejects.toThrow(NotFoundError);
		await say(app, "mine");
		await expect(report(app, "r-1", minutesAfter(24 * 60))).rejects.toThrow(NotFoundError);
		await expect(report(app, "u-1")).rejects.toThrow(UnprocessableError);
		expect(app.reports.rows).toEqual([]);
	});
});

describe("ListChatRoomReports", () => {
	it("asks for fifty by default and never more", async () => {
		const app = build();

		await app.list.run({});
		await app.list.run({ room: "global", before: 40, limit: 10 });
		await app.list.run({ limit: 500 });

		expect(app.reports.pages).toEqual([
			{ room: undefined, before: undefined, limit: 50 },
			{ room: "global", before: 40, limit: 10 },
			{ room: undefined, before: undefined, limit: 50 },
		]);
	});
});
