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

/**
 * Today so far against yesterday up to the same time of day, so a morning check is
 * not compared with a whole finished day. Days start at UTC midnight, like the
 * activity buckets.
 */
export function pulseWindows(now: Date): { today: ActivityWindow; yesterday: ActivityWindow } {
	const midnight = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
	return {
		today: { from: new Date(midnight), to: now },
		yesterday: { from: new Date(midnight - DAY_MS), to: new Date(now.getTime() - DAY_MS) },
	};
}

export function sortBanListCounts(counts: readonly BanListCount[]): BanListCount[] {
	const total = (entry: BanListCount) => entry.rankedMatches + entry.unrankedMatches;
	return [...counts].sort(
		(a, b) => total(b) - total(a) || a.banListName.localeCompare(b.banListName),
	);
}
