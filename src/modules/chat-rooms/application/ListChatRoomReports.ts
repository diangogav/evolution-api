import {
	CHAT_ROOM_REPORTS_PAGE_SIZE,
	type ChatRoomReportRepository,
	type ChatRoomReportView,
} from "../domain/ChatRoom";

export type ListChatRoomReportsInput = { room?: string; before?: number; limit?: number };

/** The reports an admin reviews, newest first; `before` pages back by report id. */
export class ListChatRoomReports {
	constructor(private readonly reports: Pick<ChatRoomReportRepository, "list">) {}

	run(input: ListChatRoomReportsInput): Promise<ChatRoomReportView[]> {
		return this.reports.list({
			room: input.room,
			before: input.before,
			limit: Math.min(input.limit ?? CHAT_ROOM_REPORTS_PAGE_SIZE, CHAT_ROOM_REPORTS_PAGE_SIZE),
		});
	}
}
