import type { MigrationInterface, QueryRunner } from "typeorm";

import { FROST_VILLAGE_SET } from "./1783801100000-dress-advent-2026-week2-bosses";

const CALENDAR_ID = "advent-2026";

// Each final boss wears its own animated avatar and the frost village set, and its door
// gives that avatar as a prize. The avatars are published from the Art Studio, so every
// statement finds them by asset_ref and changes nothing for one that is missing, as in a
// local database.
export const WEEK4_BOSS_AVATARS: readonly { day: number; botName: string; assetRef: string }[] = [
	{ day: 22, botName: "AdvEspectro", assetRef: "avatars/advent-espectro/" },
	{ day: 23, botName: "AdvGuardia", assetRef: "avatars/advent-guardia/" },
	{ day: 24, botName: "AdvPrimero", assetRef: "avatars/advent-primero/" },
];

// A bot keeps one cosmetic per slot, so each look replaces whatever the bot wore.
const UPSERT_LOOKS = `INSERT INTO "bot_loadouts" ("bot_name", "cosmetic_type", "cosmetic_id")
SELECT look.bot_name, c."type", c."id"
FROM unnest($1::varchar[], $2::varchar[]) AS look(bot_name, asset_ref)
JOIN "cosmetics" c ON c."asset_ref" = look.asset_ref
ON CONFLICT ("bot_name", "cosmetic_type") DO UPDATE SET "cosmetic_id" = EXCLUDED."cosmetic_id", "updated_at" = now()`;

const DELETE_LOOKS = `DELETE FROM "bot_loadouts" bl
USING unnest($1::varchar[], $2::varchar[]) AS look(bot_name, asset_ref), "cosmetics" c
WHERE c."asset_ref" = look.asset_ref AND bl."bot_name" = look.bot_name AND bl."cosmetic_id" = c."id"`;

// The door gives the avatar once, after the prizes it already had.
const ADD_PRIZE = `UPDATE "advent_calendar_catalog" cal
SET "doors" = (
	SELECT jsonb_agg(
		CASE WHEN (door->>'day')::int = $2
			THEN jsonb_set(door, '{prize,cosmeticIds}', (door->'prize'->'cosmeticIds') || to_jsonb(c."id"::text))
			ELSE door END
		ORDER BY (door->>'day')::int)
	FROM jsonb_array_elements(cal."doors") AS door
), "updated_at" = now()
FROM "cosmetics" c
WHERE cal."id" = $1 AND c."asset_ref" = $3
	AND NOT EXISTS (
		SELECT 1 FROM jsonb_array_elements(cal."doors") AS door
		WHERE (door->>'day')::int = $2 AND door->'prize'->'cosmeticIds' ? c."id"::text
	)`;

const REMOVE_PRIZE = `UPDATE "advent_calendar_catalog" cal
SET "doors" = (
	SELECT jsonb_agg(
		CASE WHEN (door->>'day')::int = $2
			THEN jsonb_set(door, '{prize,cosmeticIds}', (door->'prize'->'cosmeticIds') - c."id"::text)
			ELSE door END
		ORDER BY (door->>'day')::int)
	FROM jsonb_array_elements(cal."doors") AS door
), "updated_at" = now()
FROM "cosmetics" c
WHERE cal."id" = $1 AND c."asset_ref" = $3`;

const LOOKS = WEEK4_BOSS_AVATARS.flatMap(({ botName, assetRef }) =>
	[assetRef, ...FROST_VILLAGE_SET].map((ref) => ({ botName, ref })),
);

// unnest pairs each bot with one asset_ref, so both arrays stay aligned.
export const WEEK4_LOOK_PARAMS: readonly [string[], string[]] = [
	LOOKS.map((look) => look.botName),
	LOOKS.map((look) => look.ref),
];

export class DressAdvent2026Week4Bosses1783901100000 implements MigrationInterface {
	name = "DressAdvent2026Week4Bosses1783901100000";

	async up(queryRunner: QueryRunner): Promise<void> {
		await queryRunner.query(UPSERT_LOOKS, [...WEEK4_LOOK_PARAMS]);
		for (const { day, assetRef } of WEEK4_BOSS_AVATARS) {
			await queryRunner.query(ADD_PRIZE, [CALENDAR_ID, day, assetRef]);
		}
	}

	async down(queryRunner: QueryRunner): Promise<void> {
		for (const { day, assetRef } of WEEK4_BOSS_AVATARS) {
			await queryRunner.query(REMOVE_PRIZE, [CALENDAR_ID, day, assetRef]);
		}
		await queryRunner.query(DELETE_LOOKS, [...WEEK4_LOOK_PARAMS]);
	}
}
