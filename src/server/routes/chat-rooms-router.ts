import { bearer } from "@elysiajs/bearer";
import { Elysia, t } from "elysia";

import { config } from "../../config";
import { ChatRoomWriterCheck } from "../../modules/chat-rooms/application/ChatRoomWriterCheck";
import { DeleteChatRoomMessage } from "../../modules/chat-rooms/application/DeleteChatRoomMessage";
import { GetChatRoomHistory } from "../../modules/chat-rooms/application/GetChatRoomHistory";
import { ListChatRoomReports } from "../../modules/chat-rooms/application/ListChatRoomReports";
import { GetChatRoomReplay } from "../../modules/chat-rooms/application/GetChatRoomReplay";
import { PostChatRoomMessage } from "../../modules/chat-rooms/application/PostChatRoomMessage";
import { ReportChatRoomMessage } from "../../modules/chat-rooms/application/ReportChatRoomMessage";
import { ChatRooms } from "../../modules/chat-rooms/domain/ChatRoom";
import { globalChatRoom } from "../../modules/chat-rooms/domain/GlobalChatRoom";
import { BunRedisChatRoomRateLimiter } from "../../modules/chat-rooms/infrastructure/BunRedisChatRoomRateLimiter";
import { ChatRoomAccountsPostgresRepository } from "../../modules/chat-rooms/infrastructure/ChatRoomAccountsPostgresRepository";
import { ChatRoomReportPostgresRepository } from "../../modules/chat-rooms/infrastructure/ChatRoomReportPostgresRepository";
import { ChatRoomHub } from "../../modules/chat-rooms/infrastructure/ChatRoomHub";
import {
	ChatRoomHistorySchema,
	ChatRoomMessageParamsSchema,
	ChatRoomMessageSchema,
	ChatRoomParamsSchema,
	ChatRoomReportSchema,
	ChatRoomReportsQuerySchema,
	PostChatRoomBodySchema,
} from "../../modules/chat-rooms/infrastructure/ChatRoomSchemas";
import { ChatRoomStreams } from "../../modules/chat-rooms/infrastructure/ChatRoomStreams";
import { RedisChatRoomPublisher } from "../../modules/chat-rooms/infrastructure/RedisChatRoomPublisher";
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
	readonly report: Runner<ReportChatRoomMessage>;
	readonly stream: Pick<ChatRoomStreams, "open">;
}

const security = [{ bearerAuth: [] }];

const messageExample = {
	id: 1042,
	author: { userId: "1b9d6bcd-bbfd-4b2d-9b5d-ab8dfbbd4bed", username: "Jaden", admin: false },
	body: "anyone up for a duel?",
	createdAt: "2026-12-30T20:05:00.000Z",
};

const STREAM_DESCRIPTION = [
	"Server-Sent Events of a chat room. Read it with `fetch` (it needs the bearer header), not `EventSource`. Any signed-in account that is not banned may read.",
	"",
	"- `event: message`, `id: <messageId>`, data the message (same shape as the history items). The `id` moves the reader's cursor.",
	'- `event: deleted`, no `id`, data `{"id": <messageId>}`: an admin removed that message or enough accounts reported it, drop it.',
	"- `event: reset`, no `id`, data `{}`: the reader may have missed messages; reload with `GET /chat/rooms/{room}/messages`.",
	"- `: ping` comment every 25 s to keep idle proxies from closing the connection.",
	"",
	"With a `Last-Event-ID` header (a message id) the stream first replays the messages after it that the room still holds, oldest first, then live events, without gaps or duplicates; when the room no longer holds what followed that id it sends `reset` instead. Without it only live events are sent: load the history first. An account holds at most 3 open streams per instance and an instance at most 2,000; beyond that the API answers 429.",
].join("\n");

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
									"Posts a message to the room and pushes it to every open stream of the room. In `global` only verified accounts (confirmed email, linked Discord, or registered before the verification cutoff) may write. The body is trimmed and must keep 1-200 characters, without control characters or links (`http://`, `https://`, `www.`). At most 5 messages per 10 s per account and room. The message disappears after 24 hours.",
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
								description:
									"Takes the message out of the room and pushes a `deleted` event to every open stream of the room. Admins only.",
								security,
								responses: {
									204: emptyOk("The message is gone"),
									...errorResponses(401, 403, 404, 422),
								},
							},
						},
					)
					.post(
						"/:room/messages/:id/report",
						async ({ userId, params, set }) => {
							await deps.report.run({
								room: params.room,
								messageId: params.id,
								reporterId: userId,
								now: deps.clock(),
							});
							set.status = 204;
						},
						{
							params: ChatRoomMessageParamsSchema,
							detail: {
								tags: ["Chat"],
								summary: "Report a chat room message",
								description:
									"Keeps a copy of the message for moderators, since the message itself expires. Reporting the same message twice counts once, and nobody reports their own. Once three different accounts reported it, it leaves the room for everyone and the open streams get a `deleted` event.",
								security,
								responses: {
									204: emptyOk("The report is recorded"),
									...errorResponses(401, 403, 404, 422),
								},
							},
						},
					)
					.get(
						"/:room/stream",
						async ({ userId, params, request }) =>
							deps.stream.open({
								room: params.room,
								userId,
								lastEventId: request.headers.get("last-event-id"),
								now: deps.clock(),
								signal: request.signal,
							}),
						{
							params: ChatRoomParamsSchema,
							detail: {
								tags: ["Chat"],
								summary: "Stream a chat room",
								description: STREAM_DESCRIPTION,
								security,
								parameters: [
									{
										name: "Last-Event-ID",
										in: "header",
										required: false,
										description:
											"The last message id the client holds; the stream replays what follows it",
										schema: { type: "string" },
									},
								],
								responses: {
									200: {
										description: "An open event stream",
										content: {
											"text/event-stream": {
												schema: t.String({ description: "Server-Sent Events, UTF-8" }),
												example: `event: message\nid: 1042\ndata: ${JSON.stringify(messageExample)}\n\nevent: deleted\ndata: {"id":1041}\n\n: ping\n\n`,
											},
										},
									},
									...errorResponses(401, 403, 404, 422, 429),
								},
							},
						},
					),
			)
	);
}

export interface AdminChatReportsRouterDependencies {
	readonly enabled: boolean;
	readonly authorizer: AdminAuthorizer;
	readonly list: Runner<ListChatRoomReports>;
}

const reportExample = {
	id: 12,
	room: "global",
	messageId: 1042,
	messageAt: "2026-12-30T20:05:00.000Z",
	body: "anyone up for a duel?",
	author: { userId: "1b9d6bcd-bbfd-4b2d-9b5d-ab8dfbbd4bed", username: "Jaden" },
	reporter: { userId: "7c9e6679-7425-40de-944b-e07fc1f90ae7", username: "Syrus" },
	createdAt: "2026-12-30T20:06:10.000Z",
};

/** Outside `requireUser`, like the other admin routers, so a banned admin token still reads. */
export function createAdminChatReportsRouter(deps: AdminChatReportsRouterDependencies) {
	return new Elysia({ prefix: "/admin/chat" })
		.use(bearer())
		.onTransform(() => {
			if (!deps.enabled) throw new NotFoundError("Not found");
		})
		.get(
			"/reports",
			({ bearer: token, query }) => {
				deps.authorizer.requireAdmin(token);
				return deps.list.run(query);
			},
			{
				query: ChatRoomReportsQuerySchema,
				detail: {
					tags: ["Chat Admin"],
					summary: "List chat room reports",
					description:
						"Reports on chat room messages, newest first, each with the copy of the message taken when it was reported. One row per reporter: a message reported by three accounts shows three times. Page back with `before` set to the last `id` received. Admins only.",
					security,
					responses: {
						200: jsonOk(t.Array(ChatRoomReportSchema), "A page of reports", [reportExample]),
						...errorResponses(401, 403, 404, 422),
					},
				},
			},
		);
}

const logger = new Pino();
const rooms = new ChatRooms([globalChatRoom({ cutoff: config.verifiedAccount.cutoff })]);
const store = new RedisChatRoomStore(redisClient);
const publisher = new RedisChatRoomPublisher(redisClient);
const reports = new ChatRoomReportPostgresRepository();
const writers = new ChatRoomWriterCheck(rooms, new ChatRoomAccountsPostgresRepository());

/**
 * The one chat rooms hub of this process: it holds the Redis subscriber connection (opened
 * on the first stream) and every local stream.
 */
export const chatRoomHub = new ChatRoomHub(logger);

export const chatRoomsRouter = createChatRoomsRouter({
	enabled: config.chatRooms.enabled,
	requireUser: defaultRequireUser,
	authorizer: adminAuthorizer,
	clock: () => new Date(),
	history: new GetChatRoomHistory(store, writers),
	post: new PostChatRoomMessage(
		writers,
		store,
		new BunRedisChatRoomRateLimiter(redisClient),
		publisher,
		logger,
	),
	remove: new DeleteChatRoomMessage(rooms, store, publisher, logger),
	report: new ReportChatRoomMessage(rooms, store, reports, publisher, logger),
	stream: new ChatRoomStreams(chatRoomHub, new GetChatRoomReplay(rooms, store), logger),
});

export const adminChatReportsRouter = createAdminChatReportsRouter({
	enabled: config.chatRooms.enabled,
	authorizer: adminAuthorizer,
	list: new ListChatRoomReports(reports),
});
