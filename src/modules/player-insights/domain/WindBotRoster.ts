/**
 * Names the duel server gives the WindBot opponents it spawns (its matchmaking bot
 * roster and the AI duel commands). Bots never carry a user id, so match rows only
 * tell them apart from guests by name; keep this list in step with the server's roster.
 */
export const WINDBOT_NAMES = [
	"Salamangreat",
	"Sky Striker",
	"Labrynth",
	"Yubel",
	"Swordsoul",
	"Ryzeal",
	"Maliss",
	"Joey",
	"Yugi",
	"Blackwing",
	"Lightsworn",
	"Machina",
	"Blitzclique",
	"Time Wizard",
	"Labrynth Gen",
] as const;

/** Advent calendar bosses are named "Adv" plus their name ("AdvPina"). */
export const ADVENT_BOSS_NAME_PATTERN = "^Adv[A-Z]";

const NAMES: ReadonlySet<string> = new Set(WINDBOT_NAMES);
const ADVENT_BOSS = new RegExp(ADVENT_BOSS_NAME_PATTERN);

export function isWindBotName(name: string): boolean {
	return NAMES.has(name) || ADVENT_BOSS.test(name);
}
