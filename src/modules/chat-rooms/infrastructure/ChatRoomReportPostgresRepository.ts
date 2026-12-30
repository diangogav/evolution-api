import { runQuery } from "../../../shared/persistence/runQuery";
import type {
	ChatRoomReport,
	ChatRoomReportPage,
	ChatRoomReportRepository,
	ChatRoomReportView,
} from "../domain/ChatRoom";

const ADD_QUERY = `INSERT INTO chat_reports
	(room, message_id, message_at, body, author_id, reporter_id, created_at)
	VALUES ($1, $2, $3, $4, $5, $6, $7)
	ON CONFLICT (room, message_id, message_at, reporter_id) DO NOTHING`;

const COUNT_QUERY = `SELECT COUNT(DISTINCT reporter_id)::int AS reporters FROM chat_reports
	WHERE room = $1 AND message_id = $2 AND message_at = $3`;

// Usernames come from the shared `users` table as they are today, not as they were.
const LIST_QUERY = `SELECT r.id, r.room, r.message_id, r.message_at, r.body, r.created_at,
		r.author_id, a.username AS author_username,
		r.reporter_id, p.username AS reporter_username
	FROM chat_reports r
	JOIN users a ON a.id = r.author_id
	JOIN users p ON p.id = r.reporter_id
	WHERE ($1::text IS NULL OR r.room = $1) AND ($2::bigint IS NULL OR r.id < $2)
	ORDER BY r.id DESC
	LIMIT $3`;

type Row = {
	id: string | number;
	room: string;
	message_id: string | number;
	message_at: Date | string;
	body: string;
	created_at: Date | string;
	author_id: string;
	author_username: string;
	reporter_id: string;
	reporter_username: string;
};

export class ChatRoomReportPostgresRepository implements ChatRoomReportRepository {
	async add(report: ChatRoomReport): Promise<void> {
		await runQuery(ADD_QUERY, [
			report.room,
			report.messageId,
			report.messageAt,
			report.body,
			report.authorId,
			report.reporterId,
			report.createdAt,
		]);
	}

	async countReporters(room: string, messageId: number, messageAt: Date): Promise<number> {
		const rows = await runQuery<{ reporters: number }>(COUNT_QUERY, [room, messageId, messageAt]);
		return Number(rows[0]?.reporters ?? 0);
	}

	async list(page: ChatRoomReportPage): Promise<ChatRoomReportView[]> {
		const rows = await runQuery<Row>(LIST_QUERY, [
			page.room ?? null,
			page.before ?? null,
			page.limit,
		]);
		return rows.map((row) => ({
			// bigserial comes back as text; ids of this table stay far below 2^53.
			id: Number(row.id),
			room: row.room,
			messageId: Number(row.message_id),
			messageAt: new Date(row.message_at).toISOString(),
			body: row.body,
			author: { userId: row.author_id, username: row.author_username },
			reporter: { userId: row.reporter_id, username: row.reporter_username },
			createdAt: new Date(row.created_at).toISOString(),
		}));
	}
}
