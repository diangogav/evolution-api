import type { EconomyRange } from "./EconomyRange";

/** Balance thresholds reported in `balances.holders`, ascending. */
export const HOLDER_THRESHOLDS = [200, 500, 1000] as const;

/** Balance a player needs to count in the active and EvoDuel holder figures. */
export const ACTIVE_HOLDER_THRESHOLD = 500;

export const BUYERS_LIMIT = 25;

const DAY_MS = 86_400_000;
const ACTIVE_WINDOW_DAYS = 7;
const EVODUEL_WINDOW_DAYS = 30;

/** Everything the store needs to read the figures; balances are all time, not range-bound. */
export interface EconomyQuery {
	readonly range: EconomyRange;
	readonly holderThresholds: readonly number[];
	readonly activeHolderThreshold: number;
	readonly activeSince: Date;
	readonly evoduelSince: Date;
	readonly buyersLimit: number;
}

export function economyQuery(range: EconomyRange): EconomyQuery {
	return {
		range,
		holderThresholds: HOLDER_THRESHOLDS,
		activeHolderThreshold: ACTIVE_HOLDER_THRESHOLD,
		activeSince: new Date(range.to.getTime() - ACTIVE_WINDOW_DAYS * DAY_MS),
		evoduelSince: new Date(range.to.getTime() - EVODUEL_WINDOW_DAYS * DAY_MS),
		buyersLimit: BUYERS_LIMIT,
	};
}

/** Essence movements of one ledger kind on one UTC date; `spent` is a positive number. */
export interface DailyKindTotal {
	readonly date: string;
	readonly kind: string;
	readonly earned: number;
	readonly spent: number;
}

export interface KindUsers {
	readonly kind: string;
	readonly users: number;
}

export interface HolderCount {
	readonly atLeast: number;
	readonly users: number;
}

export interface BalanceFigures {
	readonly total: number;
	readonly holders: readonly HolderCount[];
	readonly activeLast7Days: number;
	readonly onEvoduelLast30Days: number;
}

export interface StoreItemSales {
	readonly cosmeticId: string;
	readonly name: string;
	readonly type: string;
	readonly price: number;
	readonly active: boolean;
	readonly sales: number;
	readonly salesAllTime: number;
	readonly lastSoldAt: Date | null;
}

export interface BuyerTotals {
	readonly userId: string;
	readonly username: string | null;
	readonly purchases: number;
	readonly spent: number;
	readonly balance: number;
	readonly lastAt: Date;
}

/** Sparse figures as the store reads them: dates and kinds without movements are missing. */
export interface EconomyFigures {
	readonly daily: readonly DailyKindTotal[];
	readonly kindUsers: readonly KindUsers[];
	readonly earners: number;
	readonly spenders: number;
	readonly balances: BalanceFigures;
	readonly store: readonly StoreItemSales[];
	readonly buyers: readonly BuyerTotals[];
}

export interface EconomyStatsRepository {
	read(query: EconomyQuery): Promise<EconomyFigures>;
}

export interface KindSummary {
	kind: string;
	earned: number;
	spent: number;
	users: number;
}

export interface DaySummary {
	date: string;
	earned: number;
	spent: number;
}

export interface EconomyReport {
	readonly range: { earned: number; spent: number; earners: number; spenders: number };
	readonly byKind: KindSummary[];
	readonly byDay: DaySummary[];
	readonly balances: BalanceFigures;
	readonly store: StoreItemSales[];
	readonly buyers: BuyerTotals[];
}

export function buildEconomyReport(range: EconomyRange, figures: EconomyFigures): EconomyReport {
	const days = new Map<string, DaySummary>();
	for (const date of range.dates) days.set(date, { date, earned: 0, spent: 0 });

	const kinds = new Map<string, KindSummary>();
	const kindEntry = (kind: string) => {
		let entry = kinds.get(kind);
		if (!entry) {
			entry = { kind, earned: 0, spent: 0, users: 0 };
			kinds.set(kind, entry);
		}
		return entry;
	};

	let earned = 0;
	let spent = 0;
	for (const row of figures.daily) {
		earned += row.earned;
		spent += row.spent;
		const kind = kindEntry(row.kind);
		kind.earned += row.earned;
		kind.spent += row.spent;
		const day = days.get(row.date);
		if (day) {
			day.earned += row.earned;
			day.spent += row.spent;
		}
	}
	for (const row of figures.kindUsers) kindEntry(row.kind).users = row.users;

	return {
		range: { earned, spent, earners: figures.earners, spenders: figures.spenders },
		byKind: [...kinds.values()].sort(
			(a, b) => b.earned - a.earned || b.spent - a.spent || a.kind.localeCompare(b.kind),
		),
		byDay: [...days.values()],
		balances: {
			...figures.balances,
			holders: [...figures.balances.holders].sort((a, b) => a.atLeast - b.atLeast),
		},
		store: sortStore(figures.store),
		buyers: rankBuyers(figures.buyers),
	};
}

export function sortStore(items: readonly StoreItemSales[]): StoreItemSales[] {
	return [...items].sort(
		(a, b) =>
			b.sales - a.sales || a.name.localeCompare(b.name) || a.cosmeticId.localeCompare(b.cosmeticId),
	);
}

// Same order as the store query applies before its limit, so the cut and the order agree.
export function rankBuyers(buyers: readonly BuyerTotals[]): BuyerTotals[] {
	return [...buyers]
		.sort(
			(a, b) =>
				b.purchases - a.purchases ||
				b.spent - a.spent ||
				(a.userId < b.userId ? -1 : a.userId > b.userId ? 1 : 0),
		)
		.slice(0, BUYERS_LIMIT);
}
