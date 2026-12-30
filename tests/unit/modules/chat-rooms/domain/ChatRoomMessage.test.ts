import { describe, expect, it } from "bun:test";

import {
	chatRoomBody,
	InvalidChatRoomBody,
	isLive,
} from "../../../../../src/modules/chat-rooms/domain/ChatRoomMessage";

describe("chatRoomBody", () => {
	it("returns the body trimmed", () => {
		expect(chatRoomBody("  anyone for a duel?  ")).toBe("anyone for a duel?");
	});

	it("counts an emoji as one character", () => {
		expect(chatRoomBody("🔥".repeat(200))).toHaveLength(400);
		expect(() => chatRoomBody("🔥".repeat(201))).toThrow(InvalidChatRoomBody);
	});

	it("refuses an empty body, a line break and a link", () => {
		expect(() => chatRoomBody("   ")).toThrow("cannot be empty");
		expect(() => chatRoomBody("one\ntwo")).toThrow("control characters");
		expect(() => chatRoomBody("trailing\n")).toThrow("control characters");
		expect(() => chatRoomBody("see https://example.com")).toThrow("Links are not allowed");
		expect(() => chatRoomBody("see WWW.example.com")).toThrow("Links are not allowed");
	});
});

describe("isLive", () => {
	const now = new Date("2026-12-30T20:00:00.000Z");

	it("keeps a message for 24 hours and not a millisecond more", () => {
		expect(isLive({ createdAt: new Date("2026-12-29T20:00:00.001Z") }, now)).toBe(true);
		expect(isLive({ createdAt: new Date("2026-12-29T20:00:00.000Z") }, now)).toBe(false);
	});
});
