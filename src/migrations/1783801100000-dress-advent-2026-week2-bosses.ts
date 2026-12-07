import type { MigrationInterface, QueryRunner } from "typeorm";

// The week 2 Sentinels wear the same frost village set as week 1 and the avatar of their
// faction. Every look is published from the Art Studio or the shop, so it is found by
// asset_ref; a missing one changes nothing, as in a local database.
export const WEEK2_BOSS_AVATARS: readonly { botName: string; assetRef: string }[] = [
	{ botName: "AdvGemelas", assetRef: "avatars/advent-sentinel-wood/" },
	{ botName: "AdvCarbon", assetRef: "avatars/advent-sentinel-ember/" },
	{ botName: "AdvVentisca", assetRef: "avatars/advent-sentinel-frost/" },
	{ botName: "AdvOropel", assetRef: "avatars/advent-sentinel-sakura/" },
	{ botName: "AdvVillancico", assetRef: "avatars/advent-sentinel-arcane/" },
	{ botName: "AdvAurora", assetRef: "avatars/advent-sentinel-arcane/" },
	// The Hollow have no Sentinel avatar yet: Nox wears the Hollow Revenant.
	{ botName: "AdvNox", assetRef: "avatars/hollow-revenant/" },
];

export const FROST_VILLAGE_SET: readonly string[] = [
	"playmats/frost-village-cenital/",
	"sleeves/advent-frost-seal/",
	"lanes/advent-pine/",
	"ambience/snowfall/",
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

const LOOKS = WEEK2_BOSS_AVATARS.flatMap(({ botName, assetRef }) =>
	[assetRef, ...FROST_VILLAGE_SET].map((ref) => ({ botName, ref })),
);

// unnest pairs each bot with one asset_ref, so both arrays stay aligned.
export const WEEK2_LOOK_PARAMS: readonly [string[], string[]] = [
	LOOKS.map((look) => look.botName),
	LOOKS.map((look) => look.ref),
];

export class DressAdvent2026Week2Bosses1783801100000 implements MigrationInterface {
	name = "DressAdvent2026Week2Bosses1783801100000";

	async up(queryRunner: QueryRunner): Promise<void> {
		await queryRunner.query(UPSERT_LOOKS, [...WEEK2_LOOK_PARAMS]);
	}

	async down(queryRunner: QueryRunner): Promise<void> {
		await queryRunner.query(DELETE_LOOKS, [...WEEK2_LOOK_PARAMS]);
	}
}
