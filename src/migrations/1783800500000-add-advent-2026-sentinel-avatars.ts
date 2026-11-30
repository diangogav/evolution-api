import type { MigrationInterface, QueryRunner } from "typeorm";

// The Sentinel avatars are published from the Art Studio (active, not for sale), so their
// ids only exist where they were published. Every statement finds them by asset_ref and
// changes nothing for one that is missing, as in a local database.
const CALENDAR_ID = "advent-2026";

// Fenn has his own avatar, which door 1 also gives as the welcome prize; every other
// Sentinel wears the one of its faction.
export const FENN_ASSET_REF = "avatars/advent-fenn/";
const WELCOME_DAY = 1;

export const SENTINEL_AVATARS: readonly { botName: string; assetRef: string }[] = [
	{ botName: "AdvFenn", assetRef: FENN_ASSET_REF },
	{ botName: "AdvCeniza", assetRef: "avatars/advent-sentinel-ember/" },
	{ botName: "AdvFarolero", assetRef: "avatars/advent-sentinel-sakura/" },
	{ botName: "AdvPina", assetRef: "avatars/advent-sentinel-wood/" },
	{ botName: "AdvCascabel", assetRef: "avatars/advent-sentinel-arcane/" },
	{ botName: "AdvCarambano", assetRef: "avatars/advent-sentinel-frost/" },
	{ botName: "AdvJengibre", assetRef: "avatars/advent-sentinel-ember/" },
];

// A bot keeps one cosmetic per slot, so the avatar replaces whatever it wore.
const UPSERT_LOOKS = `INSERT INTO "bot_loadouts" ("bot_name", "cosmetic_type", "cosmetic_id")
SELECT look.bot_name, c."type", c."id"
FROM unnest($1::varchar[], $2::varchar[]) AS look(bot_name, asset_ref)
JOIN "cosmetics" c ON c."asset_ref" = look.asset_ref
ON CONFLICT ("bot_name", "cosmetic_type") DO UPDATE SET "cosmetic_id" = EXCLUDED."cosmetic_id", "updated_at" = now()`;

const DELETE_LOOKS = `DELETE FROM "bot_loadouts" bl
USING unnest($1::varchar[], $2::varchar[]) AS look(bot_name, asset_ref), "cosmetics" c
WHERE c."asset_ref" = look.asset_ref AND bl."bot_name" = look.bot_name AND bl."cosmetic_id" = c."id"`;

// Door 1 also gives Fenn's avatar, once.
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

function lookParams(): [string[], string[]] {
	return [
		SENTINEL_AVATARS.map((look) => look.botName),
		SENTINEL_AVATARS.map((look) => look.assetRef),
	];
}

export class AddAdvent2026SentinelAvatars1783800500000 implements MigrationInterface {
	name = "AddAdvent2026SentinelAvatars1783800500000";

	async up(queryRunner: QueryRunner): Promise<void> {
		await queryRunner.query(UPSERT_LOOKS, lookParams());
		await queryRunner.query(ADD_PRIZE, [CALENDAR_ID, WELCOME_DAY, FENN_ASSET_REF]);
	}

	async down(queryRunner: QueryRunner): Promise<void> {
		await queryRunner.query(REMOVE_PRIZE, [CALENDAR_ID, WELCOME_DAY, FENN_ASSET_REF]);
		await queryRunner.query(DELETE_LOOKS, lookParams());
	}
}
