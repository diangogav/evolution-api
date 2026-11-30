import type { MigrationInterface, QueryRunner } from "typeorm";

import {
	PINE_PLATE_ASSET_REF,
	PLATE_AND_SNOW_BOTS,
} from "./1783800600000-add-advent-2026-boss-plate-and-snow";

// 1783800600000 ran before the pine zone plate was published, so it linked only
// the snowfall. This links the plate to the week 1 bosses now that it exists; it
// still changes nothing where the plate is missing.
const UPSERT_PLATE = `INSERT INTO "bot_loadouts" ("bot_name", "cosmetic_type", "cosmetic_id")
SELECT bot.name, c."type", c."id"
FROM unnest($1::varchar[]) AS bot(name)
JOIN "cosmetics" c ON c."asset_ref" = $2
ON CONFLICT ("bot_name", "cosmetic_type") DO UPDATE SET "cosmetic_id" = EXCLUDED."cosmetic_id", "updated_at" = now()`;

const DELETE_PLATE = `DELETE FROM "bot_loadouts" bl
USING "cosmetics" c
WHERE c."asset_ref" = $2 AND bl."cosmetic_id" = c."id" AND bl."bot_name" = ANY($1::varchar[])`;

export class RelinkAdvent2026PinePlate1783800700000 implements MigrationInterface {
	name = "RelinkAdvent2026PinePlate1783800700000";

	async up(queryRunner: QueryRunner): Promise<void> {
		await queryRunner.query(UPSERT_PLATE, [PLATE_AND_SNOW_BOTS, PINE_PLATE_ASSET_REF]);
	}

	async down(queryRunner: QueryRunner): Promise<void> {
		await queryRunner.query(DELETE_PLATE, [PLATE_AND_SNOW_BOTS, PINE_PLATE_ASSET_REF]);
	}
}
