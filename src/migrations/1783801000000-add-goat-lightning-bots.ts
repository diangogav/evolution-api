import { randomBytes } from "node:crypto";
import bcrypt from "bcrypt";
import type { MigrationInterface, QueryRunner } from "typeorm";

/**
 * WindBot entrants for Goat lightning tournaments: the first seven advent bosses, which
 * already play Goat duels and are in the duel server's botlist under these names, so the
 * roster needs no server change. Each one is a `users` row that cannot log in, as in the
 * first roster (`1783500000000-lightning-bot-fill`).
 */
export const GOAT_LIGHTNING_BOTS: ReadonlyArray<{
	id: string;
	botName: string;
	username: string;
}> = [
	{ id: "00000000-0000-4000-8000-00000000b301", botName: "AdvFenn", username: "Fenn Bot" },
	{ id: "00000000-0000-4000-8000-00000000b302", botName: "AdvCeniza", username: "Ceniza Bot" },
	{ id: "00000000-0000-4000-8000-00000000b303", botName: "AdvFarolero", username: "Farolero Bot" },
	{ id: "00000000-0000-4000-8000-00000000b304", botName: "AdvPina", username: "Pina Bot" },
	{ id: "00000000-0000-4000-8000-00000000b305", botName: "AdvCascabel", username: "Cascabel Bot" },
	{
		id: "00000000-0000-4000-8000-00000000b306",
		botName: "AdvCarambano",
		username: "Carambano Bot",
	},
	{ id: "00000000-0000-4000-8000-00000000b307", botName: "AdvJengibre", username: "Jengibre Bot" },
];

const FORMAT = "goat";
// The first roster took 0 to 11; `sort_order` only orders the bots of one format.
const FIRST_SORT_ORDER = 100;

// Not exported: TypeORM loads every function a migration file exports as a migration class.
const botEmail = (botName: string) => `${botName.toLowerCase()}@bots.evolution.invalid`;

export class AddGoatLightningBots1783801000000 implements MigrationInterface {
	name = "AddGoatLightningBots1783801000000";

	async up(queryRunner: QueryRunner): Promise<void> {
		// Usernames are compared ignoring case everywhere else, so a clash is checked the same way.
		const usernames = GOAT_LIGHTNING_BOTS.map((bot) => bot.username.toLowerCase());
		const emails = GOAT_LIGHTNING_BOTS.map((bot) => botEmail(bot.botName));
		const taken: Array<{ username: string; email: string }> = await queryRunner.query(
			`SELECT "username", "email" FROM "users" WHERE lower("username") = ANY($1) OR lower("email") = ANY($2)`,
			[usernames, emails],
		);
		if (taken.length > 0) {
			throw new Error(
				`Goat lightning bot accounts clash with existing users: ${taken.map((row) => row.username).join(", ")}`,
			);
		}

		for (const [index, bot] of GOAT_LIGHTNING_BOTS.entries()) {
			const unusable = await bcrypt.hash(randomBytes(32).toString("hex"), 10);
			await queryRunner.query(
				`INSERT INTO "users" ("id", "username", "password", "secure_password", "email") VALUES ($1, $2, $3, $3, $4)`,
				[bot.id, bot.username, unusable, botEmail(bot.botName)],
			);
			await queryRunner.query(
				`INSERT INTO "lightning_bot_accounts" ("user_id", "format", "bot_name", "sort_order") VALUES ($1, $2, $3, $4)`,
				[bot.id, FORMAT, bot.botName, FIRST_SORT_ORDER + index],
			);
		}
	}

	async down(queryRunner: QueryRunner): Promise<void> {
		// The roster rows, entries and results of these bots go with them (the FKs cascade from users).
		await queryRunner.query(`DELETE FROM "users" WHERE "id" = ANY($1)`, [
			GOAT_LIGHTNING_BOTS.map((bot) => bot.id),
		]);
	}
}
