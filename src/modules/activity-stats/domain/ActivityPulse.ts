const DAY_MS = 86_400_000;

/** A half-open time window: `from` inclusive, `to` exclusive. */
export interface ActivityWindow {
	readonly from: Date;
	readonly to: Date;
}

export interface PulseCounts {
	readonly newUsers: number;
	readonly activePlayers: number;
	readonly rankedMatches: number;
	readonly unrankedMatches: number;
	readonly evoduelRankedMatches: number;
	readonly evoduelUnrankedMatches: number;
	/** EvoDuel unranked matches where one side is a WindBot. */
	readonly evoduelUnrankedVsBots: number;
}

export interface BanListCount {
	readonly banListName: string;
	readonly rankedMatches: number;
	readonly unrankedMatches: number;
}

export interface ActivityPulseRepository {
	countWindow(window: ActivityWindow): Promise<PulseCounts>;
	countBanLists(window: ActivityWindow): Promise<BanListCount[]>;
}

export const PULSE_PERIODS = ["day", "week", "month"] as const;
export type PulsePeriod = (typeof PULSE_PERIODS)[number];

/**
 * The current day, week or month so far against the previous one cut at the same
 * point, so a check in the middle of a period is never compared with a finished one.
 * Periods start at UTC midnight like the activity buckets; weeks start on Monday.
 * A month is cut at the same elapsed time into the previous month, capped at its
 * end, so the 31st is compared with the whole of a 30-day month.
 */
export function pulseWindows(
	now: Date,
	period: PulsePeriod,
): { current: ActivityWindow; previous: ActivityWindow } {
	const midnight = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
	if (period === "day") return shiftedBack(midnight, now, DAY_MS);
	if (period === "week") {
		const daysSinceMonday = (new Date(midnight).getUTCDay() + 6) % 7;
		return shiftedBack(midnight - daysSinceMonday * DAY_MS, now, 7 * DAY_MS);
	}
	const start = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1);
	const previousStart = Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 1, 1);
	const elapsed = now.getTime() - start;
	return {
		current: { from: new Date(start), to: now },
		previous: {
			from: new Date(previousStart),
			to: new Date(Math.min(previousStart + elapsed, start)),
		},
	};
}

function shiftedBack(
	start: number,
	now: Date,
	length: number,
): { current: ActivityWindow; previous: ActivityWindow } {
	return {
		current: { from: new Date(start), to: now },
		previous: { from: new Date(start - length), to: new Date(now.getTime() - length) },
	};
}

export function sortBanListCounts(counts: readonly BanListCount[]): BanListCount[] {
	const total = (entry: BanListCount) => entry.rankedMatches + entry.unrankedMatches;
	return [...counts].sort(
		(a, b) => total(b) - total(a) || a.banListName.localeCompare(b.banListName),
	);
}
