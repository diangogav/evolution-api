import { bearer } from "@elysiajs/bearer";
import { Elysia } from "elysia";

import { config } from "../../config";
import { ChatRoomWriterCheck } from "../../modules/chat-rooms/application/ChatRoomWriterCheck";
import { DeleteChatRoomMessage } from "../../modules/chat-rooms/application/DeleteChatRoomMessage";
import { GetChatRoomHistory } from "../../modules/chat-rooms/application/GetChatRoomHistory";
import { PostChatRoomMessage } from "../../modules/chat-rooms/application/PostChatRoomMessage";
import { ChatRooms } from "../../modules/chat-rooms/domain/ChatRoom";
import { globalChatRoom } from "../../modules/chat-rooms/domain/GlobalChatRoom";
import { BunRedisChatRoomRateLimiter } from "../../modules/chat-rooms/infrastructure/BunRedisChatRoomRateLimiter";
import { ChatRoomAccountsPostgresRepository } from "../../modules/chat-rooms/infrastructure/ChatRoomAccountsPostgresRepository";
import {
	ChatRoomHistorySchema,
	ChatRoomMessageParamsSchema,
	ChatRoomMessageSchema,
	ChatRoomParamsSchema,
	PostChatRoomBodySchema,
} from "../../modules/chat-rooms/infrastructure/ChatRoomSchemas";
import { RedisChatRoomStore } from "../../modules/chat-rooms/infrastructure/RedisChatRoomStore";
import { NotFoundError } from "../../shared/errors/NotFoundError";
import { Pino } from "../../shared/logger/infrastructure/Pino";
import { redisClient } from "../../shared/redis/redisClient";
import { type AdminAuthorizer, adminAuthorizer } from "../auth/AdminAuthorizer";
import { type createRequireUser, requireUser as defaultRequireUser } from "../auth/requireUser";
import { emptyOk, errorResponses, jsonOk } from "../openapi/responses";

type Runner<T> = Pick<T, Extract<keyof T, "run">>;

export interface ChatRoomsRouterDependencies {
	/** CHAT_ROOMS_ENABLED. Off, every route answers 404 before anything else is looked at. */
	readonly enabled: boolean;
	readonly requireUser: ReturnType<typeof createRequireUser>;
	readonly authorizer: AdminAuthorizer;
	readonly clock: () => Date;
	readonly history: Runner<GetChatRoomHistory>;
	readonly post: Runner<PostChatRoomMessage>;
	readonly remove: Runner<DeleteChatRoomMessage>;
}

const security = [{ bearerAuth: [] }];

const messageExample = {
	id: 1042,
	author: { userId: "1b9d6bcd-bbfd-4b2d-9b5d-ab8dfbbd4bed", username: "Jaden", admin: false },
	body: "anyone up for a duel?",
	createdAt: "2026-12-30T20:05:00.000Z",
};

/** Chat rooms: public channels whose messages live a day in Redis. */
export function createChatRoomsRouter(deps: ChatRoomsRouterDependencies) {
	return (
		new Elysia({ prefix: "/chat/rooms" })
			.use(bearer())
			// Before validation and authentication, so a switched-off API gives nothing away.
			.onTransform(() => {
				if (!deps.enabled) throw new NotFoundError("Not found");
			})
			.guard({}, (app) =>
				app
					.use(deps.requireUser)
					.get(
						"/:room/messages",
						({ userId, params }) =>
							deps.history.run({ room: params.room, userId, now: deps.clock() }),
						{
							params: ChatRoomParamsSchema,
							detail: {
								tags: ["Chat"],
								summary: "Read a chat room",
								description:
									"The messages of the last 24 hours, at most the last 100, oldest first, and whether the caller may write (`writer`). Messages are not kept anywhere else: nothing older can be read. Any signed-in account that is not banned may read.",
								security,
								responses: {
									200: jsonOk(ChatRoomHistorySchema, "The room", {
										messages: [messageExample],
										writer: "allowed",
									}),
									...errorResponses(401, 403, 404, 422),
								},
							},
						},
					)
					.post(
						"/:room/messages",
						async ({ userId, params, body, set }) => {
							const view = await deps.post.run({
								room: params.room,
								userId,
								body: body.body,
								now: deps.clock(),
							});
							set.status = 201;
							return view;
						},
						{
							params: ChatRoomParamsSchema,
							body: PostChatRoomBodySchema,
							detail: {
								tags: ["Chat"],
								summary: "Write in a chat room",
								description:
									"Posts a message to the room. In `global` only verified accounts (confirmed email, linked Discord, or registered before the verification cutoff) may write. The body is trimmed and must keep 1-200 characters, without control characters or links (`http://`, `https://`, `www.`). At most 5 messages per 10 s per account and room. The message disappears after 24 hours.",
								security,
								responses: {
									201: jsonOk(ChatRoomMessageSchema, "The stored message", messageExample),
									...errorResponses(401, 403, 404, 422, 429),
								},
							},
						},
					)
					.delete(
						"/:room/messages/:id",
						async ({ bearer: token, params, set }) => {
							const admin = deps.authorizer.requireAdmin(token);
							await deps.remove.run({
								room: params.room,
								messageId: params.id,
								adminUserId: admin.userId,
							});
							set.status = 204;
						},
						{
							params: ChatRoomMessageParamsSchema,
							detail: {
								tags: ["Chat"],
								summary: "Remove a chat room message (admin)",
								description: "Takes the message out of the room. Admins only.",
								security,
								responses: {
									204: emptyOk("The message is gone"),
									...errorResponses(401, 403, 404, 422),
								},
							},
						},
					),
			)
	);
}

const rooms = new ChatRooms([globalChatRoom({ cutoff: config.verifiedAccount.cutoff })]);
const store = new RedisChatRoomStore(redisClient);
const writers = new ChatRoomWriterCheck(rooms, new ChatRoomAccountsPostgresRepository());

export const chatRoomsRouter = createChatRoomsRouter({
	enabled: config.chatRooms.enabled,
	requireUser: defaultRequireUser,
	authorizer: adminAuthorizer,
	clock: () => new Date(),
	history: new GetChatRoomHistory(store, writers),
	post: new PostChatRoomMessage(writers, store, new BunRedisChatRoomRateLimiter(redisClient)),
	remove: new DeleteChatRoomMessage(rooms, store, new Pino()),
});
