import type { MigrationInterface, QueryRunner } from "typeorm";

import { FROST_VILLAGE_BOTS } from "./1783800300000-add-advent-2026-frost-village";

// The pine zone plate is published from the Art Studio and the snowfall ambience is the
// shop's free "Nevada", so both are found by asset_ref; a missing one changes nothing,
// as in a local database.
export const PINE_PLATE_ASSET_REF = "lanes/advent-pine/";
export const SNOWFALL_ASSET_REF = "ambience/snowfall/";

export const PLATE_AND_SNOW_BOTS: readonly string[] = FROST_VILLAGE_BOTS;

// A bot keeps one cosmetic per slot, so each replaces whatever the bot wore.
const UPSERT_LOOKS = `INSERT INTO "bot_loadouts" ("bot_name", "cosmetic_type", "cosmetic_id")
SELECT bot.name, c."type", c."id"
FROM unnest($1::varchar[]) AS bot(name)
JOIN "cosmetics" c ON c."asset_ref" = ANY($2::varchar[])
ON CONFLICT ("bot_name", "cosmetic_type") DO UPDATE SET "cosmetic_id" = EXCLUDED."cosmetic_id", "updated_at" = now()`;

const DELETE_LOOKS = `DELETE FROM "bot_loadouts" bl
USING "cosmetics" c
WHERE c."asset_ref" = ANY($2::varchar[]) AND bl."cosmetic_id" = c."id" AND bl."bot_name" = ANY($1::varchar[])`;

const ASSET_REFS = [PINE_PLATE_ASSET_REF, SNOWFALL_ASSET_REF];

export class AddAdvent2026BossPlateAndSnow1783800600000 implements MigrationInterface {
	name = "AddAdvent2026BossPlateAndSnow1783800600000";

	async up(queryRunner: QueryRunner): Promise<void> {
		await queryRunner.query(UPSERT_LOOKS, [PLATE_AND_SNOW_BOTS, ASSET_REFS]);
	}

	async down(queryRunner: QueryRunner): Promise<void> {
		await queryRunner.query(DELETE_LOOKS, [PLATE_AND_SNOW_BOTS, ASSET_REFS]);
	}
}
