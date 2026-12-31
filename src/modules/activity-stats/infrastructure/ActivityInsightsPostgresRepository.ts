import { dataSource } from "../../../evolution-types/src/data-source";
import type { QueryableManager } from "../../../shared/persistence/QueryableManager";
import type { LoadBotRoster } from "../../bot-catalog";
import type {
	ActivityPulseRepository,
	ActivityWindow,
	BanListCount,
	PulseCounts,
} from "../domain/ActivityPulse";
import type {
	HourlyActivityRepository,
	HourlyCell,
	HourlyCounts,
	HourlyPlayers,
} from "../domain/HourlyActivity";

// `created_at` columns are `timestamp without time zone` holding UTC, so window bounds
// are turned into UTC wall time before comparing. Parameters: $1 from, $2 to (ISO).
const IN_WINDOW = `created_at >= ($1::timestamptz AT TIME ZONE 'UTC')
	AND created_at < ($2::timestamptz AT TIME ZONE 'UTC')`;

// A side is a WindBot when it has no registered id, sent no client and carries a bot
// name; guests of the web client always send one, so they never match.
// Parameters: $3 bot names.
const botSide = (side: "player" | "opponent") => `(
	COALESCE(${side}_ids, '') = ''
	AND replace(COALESCE(${side}_clients, ''), ',', '') = ''
	AND EXISTS (
		SELECT 1 FROM unnest(string_to_array(${side}_names, ',')) AS bot(name)
		WHERE bot.name = ANY($3::text[])
	)
)`;

// Ranked rows are one per player, so games are grouped by game_id; `client` is the
// row's own player, so a game is EvoDuel when any of its rows says so.
const PULSE_SQL = `
	WITH ranked AS (
		SELECT game_id, bool_or(client = 'evoduel') IS TRUE AS is_evoduel
		FROM matches
		WHERE anulled = false AND deleted_at IS NULL AND ${IN_WINDOW}
		GROUP BY game_id
	), unranked AS (
		SELECT player_ids, opponent_ids,
			(COALESCE(player_clients, '') || ',' || COALESCE(opponent_clients, '')) ~ '(^|,)evoduel(,|$)' AS is_evoduel,
			${botSide("player")} OR ${botSide("opponent")} AS against_bot
		FROM unranked_matches
		WHERE ${IN_WINDOW}
	)
	SELECT
		(SELECT COUNT(*) FROM users WHERE deleted_at IS NULL AND ${IN_WINDOW})::int AS new_users,
		(SELECT COUNT(DISTINCT user_id) FROM (
			SELECT user_id FROM matches WHERE deleted_at IS NULL AND ${IN_WINDOW}
			UNION ALL
			SELECT ids.user_id FROM unranked
			CROSS JOIN LATERAL unnest(
				string_to_array(COALESCE(player_ids, '') || ',' || COALESCE(opponent_ids, ''), ',')
			) AS ids(user_id)
		) players WHERE user_id <> '')::int AS active_players,
		(SELECT COUNT(*) FROM ranked)::int AS ranked_matches,
		(SELECT COUNT(*) FILTER (WHERE is_evoduel) FROM ranked)::int AS evoduel_ranked_matches,
		(SELECT COUNT(*) FROM unranked)::int AS unranked_matches,
		(SELECT COUNT(*) FILTER (WHERE is_evoduel) FROM unranked)::int AS evoduel_unranked_matches,
		(SELECT COUNT(*) FILTER (WHERE is_evoduel AND against_bot) FROM unranked)::int AS evoduel_unranked_vs_bots`;

const BAN_LISTS_SQL = `
	SELECT ban_list_name, SUM(ranked)::int AS ranked_matches, SUM(unranked)::int AS unranked_matches
	FROM (
		SELECT MIN(ban_list_name) AS ban_list_name, 1 AS ranked, 0 AS unranked
		FROM matches
		WHERE anulled = false AND deleted_at IS NULL AND ${IN_WINDOW}
		GROUP BY game_id
		UNION ALL
		SELECT ban_list_name, 0, 1 FROM unranked_matches WHERE ${IN_WINDOW}
	) games
	GROUP BY ban_list_name`;

// Local wall time of a UTC `created_at` in the zone given as $3.
const LOCAL = (column: string) => `((${column}) AT TIME ZONE 'UTC' AT TIME ZONE $3::text)`;

const HOURLY_CELLS_SQL = `
	SELECT ban_list_name,
		EXTRACT(HOUR FROM local_at)::int AS hour,
		EXTRACT(ISODOW FROM local_at)::int AS weekday,
		SUM(ranked)::int AS ranked_matches,
		SUM(unranked)::int AS unranked_matches
	FROM (
		SELECT MIN(ban_list_name) AS ban_list_name, ${LOCAL("MIN(created_at)")} AS local_at,
			1 AS ranked, 0 AS unranked
		FROM matches
		WHERE anulled = false AND deleted_at IS NULL AND ${IN_WINDOW}
		GROUP BY game_id
		UNION ALL
		SELECT ban_list_name, ${LOCAL("created_at")}, 0, 1
		FROM unranked_matches
		WHERE ${IN_WINDOW}
	) games
	GROUP BY 1, 2, 3`;

const HOURLY_PLAYERS_SQL = `
	SELECT ban_list_name, EXTRACT(HOUR FROM ${LOCAL("created_at")})::int AS hour,
		COUNT(DISTINCT user_id)::int AS players
	FROM matches
	WHERE anulled = false AND deleted_at IS NULL AND ${IN_WINDOW}
	GROUP BY 1, 2`;

interface PulseRow {
	new_users: number;
	active_players: number;
	ranked_matches: number;
	unranked_matches: number;
	evoduel_ranked_matches: number;
	evoduel_unranked_matches: number;
	evoduel_unranked_vs_bots: number;
}

interface BanListRow {
	ban_list_name: string;
	ranked_matches: number;
	unranked_matches: number;
}

interface HourlyCellRow extends BanListRow {
	hour: number;
	weekday: number;
}

interface HourlyPlayersRow {
	ban_list_name: string;
	hour: number;
	players: number;
}

export class ActivityInsightsPostgresRepository
	implements ActivityPulseRepository, HourlyActivityRepository
{
	constructor(
		private readonly loadBotRoster: Pick<LoadBotRoster, "run">,
		private readonly db: QueryableManager = dataSource,
	) {}

	async countWindow(window: ActivityWindow): Promise<PulseCounts> {
		const bots = await this.loadBotRoster.run();
		const rows = (await this.db.query(PULSE_SQL, [
			...windowParams(window),
			[...bots.names],
		])) as PulseRow[];
		return toPulseCounts(rows[0]);
	}

	async countBanLists(window: ActivityWindow): Promise<BanListCount[]> {
		const rows = (await this.db.query(BAN_LISTS_SQL, windowParams(window))) as BanListRow[];
		return rows.map(toBanListCount);
	}

	async countHourly(range: ActivityWindow, timeZone: string): Promise<HourlyCounts> {
		const params = [...windowParams(range), timeZone];
		const [cells, players] = await Promise.all([
			this.db.query(HOURLY_CELLS_SQL, params) as Promise<HourlyCellRow[]>,
			this.db.query(HOURLY_PLAYERS_SQL, params) as Promise<HourlyPlayersRow[]>,
		]);
		return {
			cells: cells.map(
				(row): HourlyCell => ({ ...toBanListCount(row), hour: row.hour, weekday: row.weekday }),
			),
			players: players.map(
				(row): HourlyPlayers => ({
					banListName: row.ban_list_name,
					hour: row.hour,
					players: row.players,
				}),
			),
		};
	}
}

function windowParams(window: ActivityWindow): [string, string] {
	return [window.from.toISOString(), window.to.toISOString()];
}

function toPulseCounts(row: PulseRow | undefined): PulseCounts {
	return {
		newUsers: row?.new_users ?? 0,
		activePlayers: row?.active_players ?? 0,
		rankedMatches: row?.ranked_matches ?? 0,
		unrankedMatches: row?.unranked_matches ?? 0,
		evoduelRankedMatches: row?.evoduel_ranked_matches ?? 0,
		evoduelUnrankedMatches: row?.evoduel_unranked_matches ?? 0,
		evoduelUnrankedVsBots: row?.evoduel_unranked_vs_bots ?? 0,
	};
}

function toBanListCount(row: BanListRow): BanListCount {
	return {
		banListName: row.ban_list_name,
		rankedMatches: row.ranked_matches,
		unrankedMatches: row.unranked_matches,
	};
}
