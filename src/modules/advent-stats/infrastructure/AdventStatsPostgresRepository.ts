import { runQuery } from "../../../shared/persistence/runQuery";
import type {
	AdventActivity,
	AdventStatsRepository,
	CalendarSummary,
} from "../domain/AdventReport";

// Spanish first because the calendar was written for it; an empty name counts as missing.
const CALENDAR_COLUMNS = `id,
	COALESCE(NULLIF(name->>'es', ''), NULLIF(name->>'en', ''), id) AS name,
	format, starts_at, ends_at, recovery_price, doors`;

const FIND_SQL = `SELECT ${CALENDAR_COLUMNS} FROM advent_calendar_catalog WHERE id = $1::text`;

const LATEST_SQL = `SELECT ${CALENDAR_COLUMNS} FROM advent_calendar_catalog
	ORDER BY starts_at DESC, id ASC LIMIT 1`;

// The primary key (user_id, calendar_id, day) makes the join to the day before 1:1.
// $1 calendar id.
const DOORS_SQL = `
	SELECT d.day,
		COUNT(*)::int AS players,
		COUNT(d.cleared_at)::int AS cleared,
		COUNT(d.recovered_at)::int AS recovered,
		COALESCE(SUM(d.attempts), 0)::int AS attempts,
		COUNT(prev.day)::int AS returning
	FROM advent_doors d
	LEFT JOIN advent_doors prev
		ON prev.user_id = d.user_id AND prev.calendar_id = d.calendar_id AND prev.day = d.day - 1
	WHERE d.calendar_id = $1::text
	GROUP BY d.day`;

const DUELS_SQL = `
	SELECT r.day, du.outcome, COUNT(*)::int AS duels
	FROM advent_duels du
	JOIN advent_reservations r ON r.reservation_id = du.reservation_id
	WHERE r.calendar_id = $1::text
	GROUP BY r.day, du.outcome`;

const PLAYERS_SQL = `
	SELECT d.user_id, u.username,
		COUNT(d.cleared_at)::int AS cleared,
		COALESCE(SUM(d.attempts), 0)::int AS attempts,
		COUNT(d.recovered_at)::int AS recoveries,
		MAX(d.cleared_at) AS last_cleared_at
	FROM advent_doors d
	LEFT JOIN users u ON u.id::text = d.user_id
	WHERE d.calendar_id = $1::text
	GROUP BY d.user_id, u.username`;

// Keys are `advent:<calendarId>:<door|die|recover>:<day>`. The prefix is compared as a
// plain string rather than with LIKE so ids holding `_` or `%` cannot match other
// calendars. $1 key prefix (`advent:<calendarId>:`).
const ESSENCE_SQL = `
	SELECT split_part(substr(reference_key, char_length($1::text) + 1), ':', 1) AS segment,
		COALESCE(SUM(delta), 0)::bigint AS total
	FROM essence_ledger
	WHERE kind = 'advent_calendar' AND left(reference_key, char_length($1::text)) = $1::text
	GROUP BY 1`;

interface CalendarRow {
	id: string;
	name: string;
	format: string;
	starts_at: Date | string;
	ends_at: Date | string;
	recovery_price: number | string;
	doors: unknown;
}

interface DoorRow {
	day: number;
	players: number;
	cleared: number;
	recovered: number;
	attempts: number;
	returning: number;
}

interface DuelRow {
	day: number;
	outcome: string;
	duels: number;
}

interface PlayerRow {
	user_id: string;
	username: string | null;
	cleared: number;
	attempts: number;
	recoveries: number;
	last_cleared_at: Date | string | null;
}

interface EssenceRow {
	segment: string;
	total: string | number;
}

interface StoredDoor {
	day?: unknown;
	botName?: unknown;
	prize?: { essence?: unknown } | null;
}

export class AdventStatsPostgresRepository implements AdventStatsRepository {
	async findCalendar(calendarId: string): Promise<CalendarSummary | null> {
		const [row] = await runQuery<CalendarRow>(FIND_SQL, [calendarId]);
		return row ? toCalendar(row) : null;
	}

	async findLatestCalendar(): Promise<CalendarSummary | null> {
		const [row] = await runQuery<CalendarRow>(LATEST_SQL, []);
		return row ? toCalendar(row) : null;
	}

	async readActivity(calendarId: string): Promise<AdventActivity> {
		const [doors, duels, players, essence] = await Promise.all([
			runQuery<DoorRow>(DOORS_SQL, [calendarId]),
			runQuery<DuelRow>(DUELS_SQL, [calendarId]),
			runQuery<PlayerRow>(PLAYERS_SQL, [calendarId]),
			runQuery<EssenceRow>(ESSENCE_SQL, [`advent:${calendarId}:`]),
		]);
		return {
			doors: doors.map((row) => ({
				day: Number(row.day),
				players: Number(row.players),
				cleared: Number(row.cleared),
				recovered: Number(row.recovered),
				attempts: Number(row.attempts),
				returning: Number(row.returning),
			})),
			duels: duels.map((row) => ({
				day: Number(row.day),
				outcome: row.outcome,
				duels: Number(row.duels),
			})),
			players: players.map((row) => ({
				userId: row.user_id,
				username: row.username,
				cleared: Number(row.cleared),
				attempts: Number(row.attempts),
				recoveries: Number(row.recoveries),
				lastClearedAt: row.last_cleared_at === null ? null : new Date(row.last_cleared_at),
			})),
			essence: essence.map((row) => ({ segment: row.segment, total: Number(row.total) })),
		};
	}
}

function toCalendar(row: CalendarRow): CalendarSummary {
	const doors = Array.isArray(row.doors) ? (row.doors as StoredDoor[]) : [];
	return {
		id: row.id,
		name: row.name,
		format: row.format,
		startsAt: new Date(row.starts_at),
		endsAt: new Date(row.ends_at),
		recoveryPrice: Number(row.recovery_price),
		doors: doors.map((door) => ({
			day: Number(door.day),
			botName: String(door.botName ?? ""),
			prizeEssence: Number(door.prize?.essence ?? 0),
		})),
	};
}
