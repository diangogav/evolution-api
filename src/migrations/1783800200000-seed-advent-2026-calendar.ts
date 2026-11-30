import type { MigrationInterface, QueryRunner } from "typeorm";

// The three decks players pick from, kept even with each other: one shared Goat spell and
// trap core and a monster package per theme (evolution-bot-lab `decks/advent/`). The duel
// server plays them exactly as listed, so a deck change is an UPDATE of this row.
const DECKS = [
	{
		id: "warrior",
		name: { en: "Warriors", es: "Guerreros" },
		main: [
			55144522, 79571449, 44763025, 45986603, 70828912, 5318639, 19613556, 504700116, 504700116,
			14087893, 504700123, 44095762, 53582587, 511000824, 97077563, 56120475, 56120475, 504700052,
			41420027, 39507162, 39507162, 39507162, 7572887, 10375182, 10375182, 504700077, 504700077,
			78658564, 78658564, 504700152, 504700152, 52077741, 52077741, 91152256, 91152256, 504700182,
			504700182, 75953262, 75953262, 75953262,
		],
		extra: [],
	},
	{
		id: "spellcaster",
		name: { en: "Spellcasters", es: "Lanzadores de Conjuros" },
		main: [
			55144522, 79571449, 44763025, 45986603, 70828912, 5318639, 19613556, 504700116, 504700116,
			14087893, 504700123, 44095762, 53582587, 511000824, 97077563, 56120475, 56120475, 504700052,
			41420027, 504700122, 504700122, 31560081, 69140098, 69140098, 50930991, 50930991, 15025844,
			15025844, 45141844, 45141844, 504700013, 504700013, 504700044, 504700044, 504700074,
			504700074, 71413901, 46986414, 72630549, 72630549,
		],
		extra: [],
	},
	{
		id: "zombie",
		name: { en: "Zombies", es: "Zombis" },
		main: [
			55144522, 79571449, 44763025, 45986603, 70828912, 5318639, 19613556, 504700116, 504700116,
			14087893, 504700123, 44095762, 53582587, 511000824, 97077563, 56120475, 56120475, 504700052,
			41420027, 504700135, 504700135, 504700135, 504700087, 504700087, 504700038, 24530661,
			24530661, 24530661, 44436472, 44436472, 20277860, 20277860, 26495087, 26495087, 70821187,
			70821187, 66672569, 57281778, 57281778, 19153634,
		],
		extra: [],
	},
];

// WindBot botlist names of the 24 Frost Sentinels, door n is BOTS[n - 1]. Doors 1-7 ship
// with the calendar; the later bots join the botlist before their day opens.
const BOTS = [
	"AdvFenn",
	"AdvCeniza",
	"AdvFarolero",
	"AdvPina",
	"AdvCascabel",
	"AdvCarambano",
	"AdvJengibre",
	"AdvGemelas",
	"AdvCarbon",
	"AdvVentisca",
	"AdvOropel",
	"AdvVillancico",
	"AdvAurora",
	"AdvNox",
	"AdvSabueso",
	"AdvBardo",
	"AdvVelera",
	"AdvReno",
	"AdvRelojeria",
	"AdvSierpe",
	"AdvSolsticio",
	"AdvEspectro",
	"AdvGuardia",
	"AdvPrimero",
];

const SUNDAYS = new Set([6, 13, 20]);

// Door prizes: 40 essence, 80 on Sundays, 150 on the last door. Cosmetics are added with
// an UPDATE of `doors` once they are published (door 1 gets the welcome avatar).
const DOORS = BOTS.map((botName, index) => {
	const day = index + 1;
	const essence = day === 24 ? 150 : SUNDAYS.has(day) ? 80 : 40;
	return { day, botName, prize: { essence, cosmeticIds: [] as string[] } };
});

// Rune die rolled once after a cleared door: faces 1-5 pay `essence[face - 1]`, a 6 pays `rare`.
const DIE = { essence: [5, 10, 15, 20, 25], rare: { essence: 60, cosmeticIds: [] as string[] } };

/**
 * Seeds the December 2026 advent calendar: one door a day from 1 December at 00:00 UTC,
 * each a Goat duel against one Frost Sentinel. The window runs to the end of December so
 * missed doors, the 24th included, can still be recovered for 60 essence.
 */
export class SeedAdvent2026Calendar1783800200000 implements MigrationInterface {
	name = "SeedAdvent2026Calendar1783800200000";

	async up(queryRunner: QueryRunner): Promise<void> {
		await queryRunner.query(
			`INSERT INTO "advent_calendar_catalog" ("id", "name", "description", "format", "starts_at", "ends_at", "recovery_price", "doors", "decks", "die") VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)`,
			[
				"advent-2026",
				JSON.stringify({ en: "Advent Village", es: "Aldea de Adviento" }),
				JSON.stringify({
					en: "24 doors kept by the Frost Sentinels. Each day of December one seal weakens: defeat the Sentinel inside to break it.",
					es: "24 puertas custodiadas por los Centinelas de Escarcha. Cada día de diciembre un sello se debilita: vence al Centinela que vive dentro para romperlo.",
				}),
				"goat",
				"2026-12-01T00:00:00Z",
				"2027-01-01T00:00:00Z",
				60,
				JSON.stringify(DOORS),
				JSON.stringify(DECKS),
				JSON.stringify(DIE),
			],
		);
	}

	async down(queryRunner: QueryRunner): Promise<void> {
		await queryRunner.query(`DELETE FROM "advent_calendar_catalog" WHERE "id" = $1`, [
			"advent-2026",
		]);
	}
}
