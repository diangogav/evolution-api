import type { MigrationInterface, QueryRunner } from "typeorm";

import { FROST_VILLAGE_SET } from "./1783801100000-dress-advent-2026-week2-bosses";

// The week 4 Sentinels wear the frost village set and the avatar of their faction, found
// by asset_ref like the earlier weeks; a missing one changes nothing, as in a local database.
export const WEEK4_BOSS_AVATARS: readonly { botName: string; assetRef: string }[] = [
	// The Hollow have no Sentinel avatar yet: the Spectre wears the Hollow Revenant, like Nox.
	{ botName: "AdvEspectro", assetRef: "avatars/hollow-revenant/" },
	{ botName: "AdvGuardia", assetRef: "avatars/advent-sentinel-frost/" },
	// No First Sentinel avatar exists yet: the last boss wears the arcane Sentinel.
	{ botName: "AdvPrimero", assetRef: "avatars/advent-sentinel-arcane/" },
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
	}

	async down(queryRunner: QueryRunner): Promise<void> {
		await queryRunner.query(DELETE_LOOKS, [...WEEK4_LOOK_PARAMS]);
	}
}
