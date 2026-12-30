import { RedisClient } from "bun";

import { config } from "../../../config";
import type { Logger } from "../../../shared/logger/domain/Logger";
import type { ChatRoomEvent } from "../domain/ChatRoom";
import { CHAT_ROOMS_CHANNEL } from "./RedisChatRoomPublisher";

/** Open chat streams one user may hold on one instance. */
export const CHAT_ROOM_STREAMS_PER_USER = 3;
/** Open chat streams one instance holds in total. */
export const CHAT_ROOM_STREAMS_TOTAL = 2000;

/** A chat event, or `reset`: live events may have had a gap, so the reader reloads. */
export type ChatRoomHubEvent = ChatRoomEvent | { type: "reset" };

export type ChatRoomListener = (event: ChatRoomHubEvent) => void;

/** The part of a Bun RedisClient the hub needs; a subscribed client accepts nothing else. */
export interface ChatRoomSubscriberClient {
	subscribe(channel: string, listener: (message: string, channel: string) => void): Promise<number>;
	unsubscribe(channel: string): Promise<void>;
	close(): void;
	/** Fires on every connection, including each automatic reconnection. */
	onconnect: (() => void) | null;
	/** Fires once the client stops reconnecting; it is unusable afterwards. */
	onclose: ((error: Error) => void) | null;
}

type Registration = { room: string; userId: string; listener: ChatRoomListener };

/**
 * Delivers the rooms' events from Redis to the streams open on this instance, each to the
 * streams of its room. It owns a connection of its own because a subscribed Bun RedisClient
 * refuses every other command.
 *
 * There is one channel for every room, so it stays subscribed from the first stream on instead of
 * following the listener count; an idle subscription costs Redis nothing. Redis calls run
 * one after another on a single queue.
 *
 * Redis forgets the subscription when the connection drops. After a reconnection the hub
 * subscribes again, and after a client that stopped reconnecting it opens a new one; either
 * way the open streams get a `reset` once subscribed, since events published in between
 * never reached them.
 */
export class ChatRoomHub {
	private readonly listeners = new Set<Registration>();
	private readonly perUser = new Map<string, number>();
	private subscribed = false;
	/** The subscription may predate a reconnection: drop it and subscribe again. */
	private stale = false;
	/** Open streams get a `reset` once the channel is subscribed again. */
	private needsReset = false;
	private queue: Promise<void> = Promise.resolve();
	private client: ChatRoomSubscriberClient | null = null;
	private closed = false;

	constructor(
		private readonly logger: Pick<Logger, "error">,
		private readonly createClient: () => ChatRoomSubscriberClient = () =>
			new RedisClient(config.redis.url),
	) {}

	/** Registers a stream unless the user or the instance is at its limit; null when refused. */
	tryRegister(room: string, userId: string, listener: ChatRoomListener): (() => void) | null {
		if (this.listeners.size >= CHAT_ROOM_STREAMS_TOTAL) return null;
		if (this.listenerCountOf(userId) >= CHAT_ROOM_STREAMS_PER_USER) return null;
		const registration: Registration = { room, userId, listener };
		this.listeners.add(registration);
		this.perUser.set(userId, this.listenerCountOf(userId) + 1);
		if (!this.subscribed) this.sync();

		let removed = false;
		return () => {
			if (removed) return;
			removed = true;
			this.remove(registration);
		};
	}

	/**
	 * Resolves once every subscription change queued so far has run, successfully or not. A
	 * stream awaits it before reading its replay, so no message falls between the two.
	 */
	whenSettled(): Promise<void> {
		return this.queue;
	}

	listenerCount(): number {
		return this.listeners.size;
	}

	listenerCountOf(userId: string): number {
		return this.perUser.get(userId) ?? 0;
	}

	/** Drops every listener and the subscriber connection. */
	close(): void {
		this.closed = true;
		this.listeners.clear();
		this.perUser.clear();
		this.subscribed = false;
		this.client?.close();
		this.client = null;
	}

	private remove(registration: Registration): void {
		if (!this.listeners.delete(registration)) return;
		const left = this.listenerCountOf(registration.userId) - 1;
		if (left > 0) this.perUser.set(registration.userId, left);
		else this.perUser.delete(registration.userId);
	}

	private sync(): void {
		this.queue = this.queue.then(() => this.reconcile());
	}

	// Never rejects: a failed Redis call is logged and the next stream that opens tries again.
	private async reconcile(): Promise<void> {
		if (this.closed) return;
		let action = "unsubscribe from";
		try {
			if (this.stale) {
				// Bun keeps the channel's callback across a reconnection although Redis dropped the
				// subscription, and subscribe adds a callback even when one is there, so the old
				// one goes first or every message would arrive twice.
				if (this.subscribed) {
					await this.subscriber().unsubscribe(CHAT_ROOMS_CHANNEL);
					this.subscribed = false;
				}
				this.stale = false;
			}
			if (this.subscribed) return;
			action = "subscribe to";
			const client = this.subscriber();
			await client.subscribe(CHAT_ROOMS_CHANNEL, this.onMessage);
			// A client replaced meanwhile is gone; the sync queued with the replacement
			// subscribes on the new one.
			if (this.closed || client !== this.client) return;
			this.subscribed = true;
			if (this.needsReset) {
				this.needsReset = false;
				this.notify({ type: "reset" });
			}
		} catch (error) {
			this.logger.error(
				`Chat rooms could not ${action} ${CHAT_ROOMS_CHANNEL}: ${errorMessage(error)}`,
			);
		}
	}

	private subscriber(): ChatRoomSubscriberClient {
		if (!this.client) {
			const client = this.createClient();
			let connections = 0;
			client.onconnect = () => {
				connections += 1;
				if (connections > 1) this.onReconnect(client);
			};
			client.onclose = (error) => this.onGiveUp(client, error);
			this.client = client;
		}
		return this.client;
	}

	private onReconnect(client: ChatRoomSubscriberClient): void {
		if (this.closed || client !== this.client) return;
		this.stale = true;
		this.needsReset = this.listeners.size > 0;
		this.sync();
	}

	private onGiveUp(client: ChatRoomSubscriberClient, error: Error): void {
		if (this.closed || client !== this.client) return;
		this.logger.error(`Chat rooms subscriber closed: ${errorMessage(error)}`);
		this.client = null;
		this.subscribed = false;
		this.stale = false;
		if (this.listeners.size === 0) return;
		this.needsReset = true;
		this.sync();
	}

	private notify(event: ChatRoomHubEvent): void {
		// A reset concerns every stream; anything else only the streams of its room.
		const room = event.type === "reset" ? null : event.room;
		// A copy: a listener may unregister itself, or another, while it runs.
		for (const registration of [...this.listeners]) {
			if (room !== null && registration.room !== room) continue;
			try {
				registration.listener(event);
			} catch (error) {
				this.logger.error(`Chat rooms listener failed: ${errorMessage(error)}`);
			}
		}
	}

	private readonly onMessage = (message: string, channel: string): void => {
		if (channel !== CHAT_ROOMS_CHANNEL) return;
		const event = parseEvent(message);
		if (!event) {
			this.logger.error(`Chat rooms dropped an unreadable event on ${channel}`);
			return;
		}
		this.notify(event);
	};
}

function parseEvent(raw: string): ChatRoomEvent | null {
	let value: unknown;
	try {
		value = JSON.parse(raw);
	} catch {
		return null;
	}
	if (!isRecord(value) || typeof value.room !== "string") return null;
	if (value.type === "deleted") {
		return typeof value.id === "number"
			? { type: "deleted", room: value.room, id: value.id }
			: null;
	}
	if (value.type === "message" && isRecord(value.message)) {
		const message = value.message;
		const author = message.author;
		const valid =
			typeof message.id === "number" &&
			typeof message.body === "string" &&
			typeof message.createdAt === "string" &&
			isRecord(author) &&
			typeof author.userId === "string" &&
			typeof author.username === "string" &&
			typeof author.admin === "boolean";
		return valid ? (value as ChatRoomEvent) : null;
	}
	return null;
}

function isRecord(value: unknown): value is Record<string, unknown> {
	return typeof value === "object" && value !== null && !Array.isArray(value);
}

function errorMessage(error: unknown): string {
	return error instanceof Error ? error.message : String(error);
}
