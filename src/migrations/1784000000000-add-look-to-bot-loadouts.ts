import type { MigrationInterface, QueryRunner } from "typeorm";

// A bot now wears one set of cosmetics per named look. The rows written so far dressed
// the bots of two events, so they become the look of that event and every bot starts
// with an empty `default` look.
export const HALLOWEEN_2026_BOTS: readonly string[] = [
	"Horde",
	"Vampires",
	"Haunted",
	"Skeletons",
	"Gravekeepers",
	"Witches",
	"Archfiends",
	"Lich",
	"DarkWorld",
	"CursedGarden",
	"Necromancer",
];

export class AddLookToBotLoadouts1784000000000 implements MigrationInterface {
	name = "AddLookToBotLoadouts1784000000000";

	async up(queryRunner: QueryRunner): Promise<void> {
		await queryRunner.query(
			`ALTER TABLE "bot_loadouts" ADD COLUMN "look" character varying(64) NOT NULL DEFAULT 'default'`,
		);
		await queryRunner.query(
			`UPDATE "bot_loadouts" SET "look" = 'advent-2026' WHERE "bot_name" LIKE 'Adv%'`,
		);
		await queryRunner.query(
			`UPDATE "bot_loadouts" SET "look" = 'halloween-2026' WHERE "bot_name" = ANY($1::varchar[])`,
			[[...HALLOWEEN_2026_BOTS]],
		);
		await queryRunner.query(`ALTER TABLE "bot_loadouts" DROP CONSTRAINT "PK_bot_loadouts"`);
		await queryRunner.query(
			`ALTER TABLE "bot_loadouts" ADD CONSTRAINT "PK_bot_loadouts" PRIMARY KEY ("bot_name", "look", "cosmetic_type")`,
		);
	}

	// Going back keeps one look per bot: the event look when it has one, as before.
	async down(queryRunner: QueryRunner): Promise<void> {
		await queryRunner.query(
			`DELETE FROM "bot_loadouts" bl WHERE bl."look" = 'default' AND EXISTS (SELECT 1 FROM "bot_loadouts" other WHERE other."bot_name" = bl."bot_name" AND other."look" <> 'default')`,
		);
		await queryRunner.query(
			`DELETE FROM "bot_loadouts" bl USING "bot_loadouts" other WHERE other."bot_name" = bl."bot_name" AND other."cosmetic_type" = bl."cosmetic_type" AND other."look" < bl."look"`,
		);
		await queryRunner.query(`ALTER TABLE "bot_loadouts" DROP CONSTRAINT "PK_bot_loadouts"`);
		await queryRunner.query(`ALTER TABLE "bot_loadouts" DROP COLUMN "look"`);
		await queryRunner.query(
			`ALTER TABLE "bot_loadouts" ADD CONSTRAINT "PK_bot_loadouts" PRIMARY KEY ("bot_name", "cosmetic_type")`,
		);
	}
}
