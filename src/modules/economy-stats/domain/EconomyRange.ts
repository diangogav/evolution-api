export const ECONOMY_DAYS = { default: 30, max: 365 } as const;

const DAY_MS = 86_400_000;

/**
 * The window `[now - days, now]`, both ends included, and every UTC date it touches.
 * The window is rolling rather than aligned to midnight, so its first and last dates
 * are partial days.
 */
export interface EconomyRange {
	readonly from: Date;
	readonly to: Date;
	readonly dates: readonly string[];
}

export function economyRange(days: number, now: Date): EconomyRange {
	if (!Number.isInteger(days) || days < 1 || days > ECONOMY_DAYS.max) {
		throw new RangeError(
			`An economy range takes between 1 and ${ECONOMY_DAYS.max} days, got ${days}`,
		);
	}
	const from = new Date(now.getTime() - days * DAY_MS);
	const dates: string[] = [];
	const last = utcMidnight(now);
	for (let day = utcMidnight(from); day <= last; day += DAY_MS) {
		dates.push(new Date(day).toISOString().slice(0, 10));
	}
	return { from, to: new Date(now.getTime()), dates };
}

function utcMidnight(date: Date): number {
	return Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate());
}
