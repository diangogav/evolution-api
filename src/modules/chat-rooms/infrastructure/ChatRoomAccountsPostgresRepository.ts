import { UserProfileRole } from "../../../evolution-types/src/types/UserProfileRole";
import { runQuery } from "../../../shared/persistence/runQuery";
import type { ChatRoomAccount, ChatRoomAccounts } from "../domain/ChatRoom";

// The shared `users` table, read-only.
const FIND_QUERY = `SELECT username, role = $2 AS admin, email_verified_at, discord_id, created_at
	FROM users WHERE id = $1`;

type Row = {
	username: string;
	admin: boolean;
	email_verified_at: Date | string | null;
	discord_id: string | null;
	created_at: Date | string | null;
};

export class ChatRoomAccountsPostgresRepository implements ChatRoomAccounts {
	async find(userId: string): Promise<ChatRoomAccount | null> {
		const [row] = await runQuery<Row>(FIND_QUERY, [userId, UserProfileRole.ADMIN]);
		if (!row) return null;
		return {
			username: row.username,
			admin: row.admin === true,
			verification: {
				emailVerifiedAt: toDate(row.email_verified_at),
				discordId: row.discord_id,
				createdAt: toDate(row.created_at),
			},
		};
	}
}

function toDate(value: Date | string | null): Date | null {
	if (value === null) return null;
	return value instanceof Date ? value : new Date(value);
}
