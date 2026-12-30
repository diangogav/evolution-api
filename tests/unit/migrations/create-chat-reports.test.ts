import { describe, expect, it } from "bun:test";
import type { QueryRunner } from "typeorm";

import { CreateChatReports1783902000000 } from "../../../src/migrations/1783902000000-create-chat-reports";

function recordingRunner() {
	const statements: string[] = [];
	const runner = { query: async (sql: string) => statements.push(sql) } as unknown as QueryRunner;
	return { runner, statements };
}

describe("CreateChatReports migration", () => {
	it("creates the reports table, one report per room, message, message time and reporter", async () => {
		const { runner, statements } = recordingRunner();

		await new CreateChatReports1783902000000().up(runner);

		expect(statements).toHaveLength(2);
		expect(statements[0]).toContain('CREATE TABLE "chat_reports"');
		expect(statements[0]).toContain('UNIQUE ("room", "message_id", "message_at", "reporter_id")');
		expect(statements[0]).toContain('REFERENCES "users"("id") ON DELETE CASCADE');
		expect(statements[1]).toContain('ON "chat_reports" ("room", "id")');
	});

	it("drops only its own table", async () => {
		const { runner, statements } = recordingRunner();

		await new CreateChatReports1783902000000().down(runner);

		expect(statements).toEqual(['DROP TABLE "chat_reports"']);
	});
});
