import type { MigrationInterface, QueryRunner } from "typeorm";

/**
 * Reports on chat room messages. A room's messages live only in Redis for a day, so each
 * report keeps a copy of the message for moderators. The message's time is part of the key
 * because its id comes from a Redis counter that starts over if Redis loses it. Only a new
 * table is created.
 */
export class CreateChatReports1783902000000 implements MigrationInterface {
	name = "CreateChatReports1783902000000";

	async up(queryRunner: QueryRunner): Promise<void> {
		await queryRunner.query(
			`CREATE TABLE "chat_reports" ("id" bigserial NOT NULL, "room" character varying(32) NOT NULL, "message_id" bigint NOT NULL, "message_at" TIMESTAMP WITH TIME ZONE NOT NULL, "body" character varying(200) NOT NULL, "author_id" character varying NOT NULL, "reporter_id" character varying NOT NULL, "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), CONSTRAINT "PK_chat_reports" PRIMARY KEY ("id"), CONSTRAINT "UQ_chat_reports_reporter" UNIQUE ("room", "message_id", "message_at", "reporter_id"), CONSTRAINT "FK_chat_reports_author" FOREIGN KEY ("author_id") REFERENCES "users"("id") ON DELETE CASCADE, CONSTRAINT "FK_chat_reports_reporter" FOREIGN KEY ("reporter_id") REFERENCES "users"("id") ON DELETE CASCADE)`,
		);
		await queryRunner.query(
			`CREATE INDEX "IDX_chat_reports_room" ON "chat_reports" ("room", "id")`,
		);
	}

	async down(queryRunner: QueryRunner): Promise<void> {
		await queryRunner.query(`DROP TABLE "chat_reports"`);
	}
}
