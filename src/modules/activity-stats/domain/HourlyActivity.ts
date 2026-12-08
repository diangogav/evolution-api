import type { ActivityWindow } from "./ActivityPulse";

export const HOURLY_DAYS = { default: 30, max: 90 } as const;

/** Where the team reads the clock; hours of play are shown in this zone by default. */
export const DEFAULT_TIME_ZONE = "America/Caracas";

const DAY_MS = 86_400_000;
const HOURS = 24;
/** ISO weekdays: 1 is Monday, 7 is Sunday (Postgres `isodow`). */
const WEEKDAYS = 7;

/** Matches of one ban list in one hour of one weekday, both in the report's time zone. */
export interface HourlyCell {
	readonly banListName: string;
	readonly hour: number;
	readonly weekday: number;
	readonly rankedMatches: number;
	readonly unrankedMatches: number;
}

/** Distinct ranked players of one ban list in one hour of the day, over the whole range. */
export interface HourlyPlayers {
	readonly banListName: string;
	readonly hour: number;
	readonly players: number;
}

export interface HourlyCounts {
	readonly cells: readonly HourlyCell[];
	readonly players: readonly HourlyPlayers[];
}

export interface HourlyActivityRepository {
	countHourly(range: ActivityWindow, timeZone: string): Promise<HourlyCounts>;
}

export interface BanListHours {
	banListName: string;
	rankedMatches: number;
	unrankedMatches: number;
	hours: { hour: number; rankedMatches: number; unrankedMatches: number; players: number }[];
	weekdays: { weekday: number; rankedMatches: number; unrankedMatches: number }[];
}

export function hourlyRange(now: Date, days: number): ActivityWindow {
	return { from: new Date(now.getTime() - days * DAY_MS), to: now };
}

export function isValidTimeZone(timeZone: string): boolean {
	if (timeZone === "") return false;
	try {
		new Intl.DateTimeFormat("en-US", { timeZone });
		return true;
	} catch {
		return false;
	}
}

export function buildHourlyReport(
	cells: readonly HourlyCell[],
	players: readonly HourlyPlayers[],
): BanListHours[] {
	const banLists = new Map<string, BanListHours>();
	const entryFor = (banListName: string): BanListHours => {
		let entry = banLists.get(banListName);
		if (!entry) {
			entry = {
				banListName,
				rankedMatches: 0,
				unrankedMatches: 0,
				hours: Array.from({ length: HOURS }, (_, hour) => ({
					hour,
					rankedMatches: 0,
					unrankedMatches: 0,
					players: 0,
				})),
				weekdays: Array.from({ length: WEEKDAYS }, (_, index) => ({
					weekday: index + 1,
					rankedMatches: 0,
					unrankedMatches: 0,
				})),
			};
			banLists.set(banListName, entry);
		}
		return entry;
	};

	for (const cell of cells) {
		const hour = entryHour(cell.hour);
		const weekday = entryWeekday(cell.weekday);
		if (hour === null || weekday === null) continue;
		const entry = entryFor(cell.banListName);
		entry.rankedMatches += cell.rankedMatches;
		entry.unrankedMatches += cell.unrankedMatches;
		const hourSlot = entry.hours[hour];
		const weekdaySlot = entry.weekdays[weekday - 1];
		if (!hourSlot || !weekdaySlot) continue;
		hourSlot.rankedMatches += cell.rankedMatches;
		hourSlot.unrankedMatches += cell.unrankedMatches;
		weekdaySlot.rankedMatches += cell.rankedMatches;
		weekdaySlot.unrankedMatches += cell.unrankedMatches;
	}

	for (const row of players) {
		const hour = entryHour(row.hour);
		const slot = hour === null ? undefined : banLists.get(row.banListName)?.hours[hour];
		if (slot) slot.players = row.players;
	}

	const total = (entry: BanListHours) => entry.rankedMatches + entry.unrankedMatches;
	return [...banLists.values()].sort(
		(a, b) => total(b) - total(a) || a.banListName.localeCompare(b.banListName),
	);
}

function entryHour(hour: number): number | null {
	return Number.isInteger(hour) && hour >= 0 && hour < HOURS ? hour : null;
}

function entryWeekday(weekday: number): number | null {
	return Number.isInteger(weekday) && weekday >= 1 && weekday <= WEEKDAYS ? weekday : null;
}
