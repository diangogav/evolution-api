import type { MigrationInterface, QueryRunner } from "typeorm";

// The Frost Village playmat is published from the Art Studio (active, not for sale), so
// its id only exists where it was published. Every statement finds it by asset_ref and
// changes nothing when it is missing, as in a local database.
export const FROST_VILLAGE_ASSET_REF = "playmats/frost-village/";

const CALENDAR_ID = "advent-2026";
const PRIZE_DAY = 24;

// The week 1 Sentinels duel on it; later doors add their bots when they are built.
export const FROST_VILLAGE_BOTS: readonly string[] = [
	"AdvFenn",
	"AdvCeniza",
	"AdvFarolero",
	"AdvPina",
	"AdvCascabel",
	"AdvCarambano",
	"AdvJengibre",
];

// A bot keeps one cosmetic per slot, so the playmat replaces whatever it wore.
const UPSERT_LOOKS = `INSERT INTO "bot_loadouts" ("bot_name", "cosmetic_type", "cosmetic_id")
SELECT bot.name, c."type", c."id"
FROM unnest($1::varchar[]) AS bot(name)
JOIN "cosmetics" c ON c."asset_ref" = $2
ON CONFLICT ("bot_name", "cosmetic_type") DO UPDATE SET "cosmetic_id" = EXCLUDED."cosmetic_id", "updated_at" = now()`;

const DELETE_LOOKS = `DELETE FROM "bot_loadouts" bl
USING "cosmetics" c
WHERE c."asset_ref" = $2 AND bl."cosmetic_id" = c."id" AND bl."bot_name" = ANY($1::varchar[])`;

// The last door also gives the playmat, once.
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

export class AddAdvent2026FrostVillage1783800300000 implements MigrationInterface {
	name = "AddAdvent2026FrostVillage1783800300000";

	async up(queryRunner: QueryRunner): Promise<void> {
		await queryRunner.query(UPSERT_LOOKS, [FROST_VILLAGE_BOTS, FROST_VILLAGE_ASSET_REF]);
		await queryRunner.query(ADD_PRIZE, [CALENDAR_ID, PRIZE_DAY, FROST_VILLAGE_ASSET_REF]);
	}

	async down(queryRunner: QueryRunner): Promise<void> {
		await queryRunner.query(REMOVE_PRIZE, [CALENDAR_ID, PRIZE_DAY, FROST_VILLAGE_ASSET_REF]);
		await queryRunner.query(DELETE_LOOKS, [FROST_VILLAGE_BOTS, FROST_VILLAGE_ASSET_REF]);
	}
}
