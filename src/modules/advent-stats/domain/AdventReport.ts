const DAY_MS = 86_400_000;

export const LEADERS_LIMIT = 30;

export interface CalendarDoor {
	readonly day: number;
	readonly botName: string;
	readonly prizeEssence: number;
}

/** A calendar as the report needs it; `name` is already resolved to one language. */
export interface CalendarSummary {
	readonly id: string;
	readonly name: string;
	readonly format: string;
	readonly startsAt: Date;
	readonly endsAt: Date;
	readonly recoveryPrice: number;
	readonly doors: readonly CalendarDoor[];
}

/** Door rows of one day; `returning` counts players who also have a row for the day before. */
export interface DoorActivity {
	readonly day: number;
	readonly players: number;
	readonly cleared: number;
	readonly recovered: number;
	readonly attempts: number;
	readonly returning: number;
}

export interface DuelOutcomeCount {
	readonly day: number;
	readonly outcome: string;
	readonly duels: number;
}

export interface PlayerProgress {
	readonly userId: string;
	readonly username: string | null;
	readonly cleared: number;
	readonly attempts: number;
	readonly recoveries: number;
	readonly lastClearedAt: Date | null;
}

/** Signed ledger sums of the calendar, by the segment after `advent:<id>:` in the key. */
export interface EssenceBySegment {
	readonly segment: string;
	readonly total: number;
}

export interface AdventActivity {
	readonly doors: readonly DoorActivity[];
	readonly duels: readonly DuelOutcomeCount[];
	readonly players: readonly PlayerProgress[];
	readonly essence: readonly EssenceBySegment[];
}

export interface AdventStatsRepository {
	findCalendar(calendarId: string): Promise<CalendarSummary | null>;
	findLatestCalendar(): Promise<CalendarSummary | null>;
	readActivity(calendarId: string): Promise<AdventActivity>;
}

export interface DuelTally {
	win: number;
	loss: number;
	void: number;
	playerVoid: number;
}

export interface DoorReport {
	day: number;
	botName: string;
	prizeEssence: number;
	open: boolean;
	players: number;
	cleared: number;
	recovered: number;
	attempts: number;
	duels: DuelTally;
	returning: number;
}

export interface AdventReport {
	readonly openDay: number;
	readonly doors: DoorReport[];
	readonly players: {
		total: number;
		clearedAny: number;
		byDoorsCleared: { doors: number; players: number }[];
	};
	readonly essence: { prizes: number; die: number; recoveries: number };
	readonly leaders: PlayerProgress[];
}

// The door open now: one more every 24 hours from the start, never past the last door.
export function openDay(startsAt: Date, doorCount: number, now: Date): number {
	const elapsed = now.getTime() - startsAt.getTime();
	if (elapsed < 0) return 0;
	return Math.min(Math.floor(elapsed / DAY_MS) + 1, doorCount);
}

const OUTCOME_FIELDS: Record<string, keyof DuelTally> = {
	win: "win",
	loss: "loss",
	void: "void",
	player_void: "playerVoid",
};

export function buildAdventReport(
	calendar: CalendarSummary,
	activity: AdventActivity,
	now: Date,
): AdventReport {
	const current = openDay(calendar.startsAt, calendar.doors.length, now);
	const activityByDay = new Map(activity.doors.map((row) => [row.day, row]));
	const duelsByDay = new Map<number, DuelTally>();
	for (const row of activity.duels) {
		const field = OUTCOME_FIELDS[row.outcome];
		if (!field) continue;
		let tally = duelsByDay.get(row.day);
		if (!tally) {
			tally = { win: 0, loss: 0, void: 0, playerVoid: 0 };
			duelsByDay.set(row.day, tally);
		}
		tally[field] += row.duels;
	}

	const doors = [...calendar.doors]
		.sort((a, b) => a.day - b.day)
		.map((door): DoorReport => {
			const rows = activityByDay.get(door.day);
			return {
				day: door.day,
				botName: door.botName,
				prizeEssence: door.prizeEssence,
				open: door.day <= current,
				players: rows?.players ?? 0,
				cleared: rows?.cleared ?? 0,
				recovered: rows?.recovered ?? 0,
				attempts: rows?.attempts ?? 0,
				duels: duelsByDay.get(door.day) ?? { win: 0, loss: 0, void: 0, playerVoid: 0 },
				returning: door.day === 1 ? 0 : (rows?.returning ?? 0),
			};
		});

	return {
		openDay: current,
		doors,
		players: {
			total: activity.players.length,
			clearedAny: activity.players.filter((player) => player.cleared > 0).length,
			byDoorsCleared: doorsClearedDistribution(activity.players),
		},
		essence: essenceTotals(activity.essence),
		leaders: rankLeaders(activity.players),
	};
}

export function doorsClearedDistribution(
	players: readonly PlayerProgress[],
): { doors: number; players: number }[] {
	const counts = new Map<number, number>();
	for (const player of players) {
		if (player.cleared < 1) continue;
		counts.set(player.cleared, (counts.get(player.cleared) ?? 0) + 1);
	}
	return [...counts.entries()]
		.sort(([a], [b]) => a - b)
		.map(([doors, count]) => ({ doors, players: count }));
}

// Recoveries are debits, so their sum is negated to report what players paid.
export function essenceTotals(rows: readonly EssenceBySegment[]): {
	prizes: number;
	die: number;
	recoveries: number;
} {
	const sum = (segment: string) =>
		rows.filter((row) => row.segment === segment).reduce((total, row) => total + row.total, 0);
	return { prizes: sum("door"), die: sum("die"), recoveries: 0 - sum("recover") };
}

// Ties on doors cleared go to whoever got there first; a player who never cleared a door
// has no time and goes last.
export function rankLeaders(players: readonly PlayerProgress[]): PlayerProgress[] {
	const time = (player: PlayerProgress) =>
		player.lastClearedAt?.getTime() ?? Number.POSITIVE_INFINITY;
	return [...players]
		.sort((a, b) => {
			if (b.cleared !== a.cleared) return b.cleared - a.cleared;
			const ta = time(a);
			const tb = time(b);
			if (ta !== tb) return ta < tb ? -1 : 1;
			return a.userId < b.userId ? -1 : a.userId > b.userId ? 1 : 0;
		})
		.slice(0, LEADERS_LIMIT);
}
