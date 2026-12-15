import type { MigrationInterface, QueryRunner } from "typeorm";

// Door 14's bot could not be played on its day, so the door stays open to every player
// until this instant instead of turning into a missed door that costs essence to recover.
export const DOOR_14_OPEN_UNTIL = "2026-12-17T00:00:00Z";

const SET_OPEN_UNTIL = `UPDATE "advent_calendar_catalog"
SET "doors" = (
	SELECT jsonb_agg(CASE WHEN (door->>'day')::int = $2 THEN door || jsonb_build_object('openUntil', $3::text) ELSE door END ORDER BY ord)
	FROM jsonb_array_elements("doors") WITH ORDINALITY AS d(door, ord)
)
WHERE "id" = $1`;

const CLEAR_OPEN_UNTIL = `UPDATE "advent_calendar_catalog"
SET "doors" = (
	SELECT jsonb_agg(CASE WHEN (door->>'day')::int = $2 THEN door - 'openUntil' ELSE door END ORDER BY ord)
	FROM jsonb_array_elements("doors") WITH ORDINALITY AS d(door, ord)
)
WHERE "id" = $1`;

export class ExtendAdvent2026Door141783801300000 implements MigrationInterface {
	name = "ExtendAdvent2026Door141783801300000";

	async up(queryRunner: QueryRunner): Promise<void> {
		await queryRunner.query(SET_OPEN_UNTIL, ["advent-2026", 14, DOOR_14_OPEN_UNTIL]);
	}

	async down(queryRunner: QueryRunner): Promise<void> {
		await queryRunner.query(CLEAR_OPEN_UNTIL, ["advent-2026", 14]);
	}
}
