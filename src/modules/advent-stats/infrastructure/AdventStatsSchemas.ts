import { t } from "elysia";

const isoTimestamp = (description: string) =>
	t.String({ description: `${description} (ISO 8601, UTC)` });

const count = (description: string) => t.Integer({ minimum: 0, description });

export const AdventStatsSchema = t.Object({
	calendar: t.Object({
		id: t.String(),
		name: t.String({ description: "Spanish name, falling back to English, then the id" }),
		format: t.String(),
		startsAt: isoTimestamp("Calendar start"),
		endsAt: isoTimestamp("Calendar end"),
		recoveryPrice: t.Integer({ minimum: 0, description: "Essence paid to recover a door" }),
		doorCount: count("Doors in the catalog"),
	}),
	now: isoTimestamp("Time the report was built"),
	openDay: count("Door open now: 0 before the start, never above the door count"),
	doors: t.Array(
		t.Object({
			day: t.Integer({ minimum: 1 }),
			botName: t.String(),
			prizeEssence: count("Essence paid for clearing the door"),
			open: t.Boolean({ description: "Whether the door has opened" }),
			players: count("Players who touched the door"),
			cleared: count("Players who cleared it"),
			recovered: count("Players who paid to recover it"),
			attempts: count("Duel attempts on the door"),
			duels: t.Object({
				win: count("Applied duels the player won"),
				loss: count("Applied duels the player lost"),
				void: count("Applied duels voided"),
				playerVoid: count("Applied duels voided by the player"),
			}),
			returning: count("Players of this door who also touched the door before"),
		}),
		{ description: "One entry per catalog door, ascending by day" },
	),
	players: t.Object({
		total: count("Players with at least one door row"),
		clearedAny: count("Players who cleared at least one door"),
		byDoorsCleared: t.Array(
			t.Object({
				doors: t.Integer({ minimum: 1, description: "Doors cleared" }),
				players: count("Players who cleared exactly that many doors"),
			}),
			{ description: "Ascending by doors cleared" },
		),
	}),
	essence: t.Object({
		prizes: t.Integer({ description: "Essence paid by door prizes" }),
		die: t.Integer({ description: "Essence paid by die rolls" }),
		recoveries: t.Integer({ description: "Essence players paid for recoveries" }),
	}),
	leaders: t.Array(
		t.Object({
			userId: t.String(),
			username: t.Union([t.String(), t.Null()]),
			cleared: count("Doors cleared"),
			attempts: count("Duel attempts over every door"),
			recoveries: count("Doors recovered"),
			lastClearedAt: t.Union([isoTimestamp("Latest door cleared"), t.Null()]),
		}),
		{ description: "Most doors cleared first, earliest to get there first; at most 30" },
	),
});
