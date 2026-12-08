import { dataSource } from "../../../evolution-types/src/data-source";
import type { QueryableManager } from "../../../shared/persistence/QueryableManager";
import type {
	AccountFacts,
	AccountHit,
	Lookalike,
	PlayerInsightsRepository,
	PlayTotals,
	UnregisteredHit,
} from "../domain/PlayerInsightsRepository";
import type { RankedRecord, UnrankedRecord } from "../domain/PlayerMatch";
import type { ProfileRange } from "../domain/PlayerProfile";
import type { SignInSession } from "../domain/SignInClient";

// `users`, `matches` and `unranked_matches` keep `created_at` as `timestamp without time
// zone` holding UTC. Reading it `AT TIME ZONE 'UTC'` hands the driver a timestamptz,
// which it turns into the right instant whatever the process time zone is.
const UTC = (column: string) => `(${column} AT TIME ZONE 'UTC')`;

// Window bounds as UTC wall time. Parameters: $2 from, $3 to (ISO).
const IN_RANGE = `created_at >= ($2::timestamptz AT TIME ZONE 'UTC')
	AND created_at < ($3::timestamptz AT TIME ZONE 'UTC')`;

const BANNED = `(u.deleted_at IS NOT NULL OR EXISTS (
	SELECT 1 FROM user_bans AS b
	WHERE b.user_id = u.id AND (b.expires_at IS NULL OR b.expires_at > now())
))`;

// simple-array columns are comma-separated text.
const HAS_ID = (side: "player" | "opponent") => `$1 = ANY(string_to_array(${side}_ids, ','))`;
const UNREGISTERED_AS = (side: "player" | "opponent") =>
	`($1 = ANY(string_to_array(${side}_names, ',')) AND COALESCE(${side}_ids, '') = '')`;

const UNRANKED_COLUMNS = `${UTC("created_at")} AS at, ban_list_name, player_names, opponent_names,
	player_ids, opponent_ids, player_clients, opponent_clients, winner_team`;

// The former name is reported only when the current one does not match. Unranked
// play counts for the last activity over the last 90 days only: those ids have no index.
const SEARCH_ACCOUNTS_SQL = `
	WITH hits AS (
		SELECT u.id, u.username, ${UTC("u.created_at")} AS created_at, u.email_verified_at,
			u.discord_id, ${BANNED} AS banned,
			CASE WHEN u.username ILIKE $1 ESCAPE '\\' THEN NULL ELSE (
				SELECT c.previous_username FROM username_changes AS c
				WHERE c.user_id = u.id AND c.previous_username ILIKE $1 ESCAPE '\\'
				ORDER BY c.changed_at DESC LIMIT 1
			) END AS matched_previous_name,
			(SELECT MAX(m.created_at) FROM matches AS m WHERE m.user_id = u.id) AS last_ranked_at
		FROM users AS u
		WHERE u.username ILIKE $1 ESCAPE '\\'
			OR EXISTS (
				SELECT 1 FROM username_changes AS c
				WHERE c.user_id = u.id AND c.previous_username ILIKE $1 ESCAPE '\\'
			)
		ORDER BY last_ranked_at DESC NULLS LAST, u.username
		LIMIT $2
	)
	SELECT id, username, created_at, email_verified_at, discord_id, banned, matched_previous_name,
		${UTC(`GREATEST(last_ranked_at, (
			SELECT MAX(x.created_at) FROM unranked_matches AS x
			WHERE x.created_at >= (now() AT TIME ZONE 'UTC') - interval '90 days'
				AND (hits.id = ANY(string_to_array(x.player_ids, ','))
					OR hits.id = ANY(string_to_array(x.opponent_ids, ',')))
		))`)} AS last_played_at
	FROM hits
	ORDER BY last_played_at DESC NULLS LAST, username`;

// Names on a side without registered ids, each with the client its slot sent.
const SEARCH_UNREGISTERED_SQL = `
	SELECT name, COUNT(*)::int AS games, ${UTC("MAX(created_at)")} AS last_played_at,
		array_agg(DISTINCT client) AS clients
	FROM (
		SELECT side.name, COALESCE(side.client, '') AS client, x.created_at
		FROM unranked_matches AS x
		CROSS JOIN LATERAL (
			SELECT slot.name, slot.client
			FROM unnest(
				string_to_array(x.player_names, ','),
				string_to_array(COALESCE(x.player_clients, ''), ',')
			) AS slot(name, client)
			WHERE COALESCE(x.player_ids, '') = ''
			UNION ALL
			SELECT slot.name, slot.client
			FROM unnest(
				string_to_array(x.opponent_names, ','),
				string_to_array(COALESCE(x.opponent_clients, ''), ',')
			) AS slot(name, client)
			WHERE COALESCE(x.opponent_ids, '') = ''
		) AS side
		WHERE x.created_at >= ($2::timestamptz AT TIME ZONE 'UTC')
	) AS names
	WHERE name ILIKE $1 ESCAPE '\\'
	GROUP BY name
	ORDER BY MAX(created_at) DESC
	LIMIT $3`;

const FIND_ACCOUNT_SQL = `
	SELECT u.id, u.username, ${UTC("u.created_at")} AS created_at, u.email_verified_at,
		u.discord_id, ${BANNED} AS banned
	FROM users AS u
	WHERE u.id = $1`;

const PREVIOUS_NAMES_SQL = `
	SELECT previous_username AS name, changed_at
	FROM username_changes
	WHERE user_id = $1
	ORDER BY changed_at DESC`;

// A refresh token family is one sign-in; its newest token carries the latest agent.
const SIGN_IN_SESSIONS_SQL = `
	SELECT (array_agg(user_agent ORDER BY created_at DESC))[1] AS user_agent,
		MAX(COALESCE(used_at, created_at)) AS last_at
	FROM refresh_tokens
	WHERE user_id = $1
	GROUP BY family_id`;

const ACCOUNT_RANKED_SQL = `
	SELECT ${UTC("created_at")} AS at, ban_list_name, opponent_names, opponent_ids, winner, client
	FROM matches
	WHERE user_id = $1 AND anulled = false AND deleted_at IS NULL AND ${IN_RANGE}`;

const ACCOUNT_UNRANKED_SQL = `
	SELECT ${UNRANKED_COLUMNS}
	FROM unranked_matches
	WHERE ${IN_RANGE} AND (${HAS_ID("player")} OR ${HAS_ID("opponent")})`;

const ACCOUNT_TOTALS_SQL = `
	WITH ranked AS (
		SELECT COUNT(*) FILTER (WHERE anulled = false AND deleted_at IS NULL)::int AS matches,
			MIN(created_at) AS first_at, MAX(created_at) AS last_at
		FROM matches WHERE user_id = $1
	), unranked AS (
		SELECT MIN(created_at) AS first_at, MAX(created_at) AS last_at
		FROM unranked_matches
		WHERE ${HAS_ID("player")} OR ${HAS_ID("opponent")}
	)
	SELECT ranked.matches AS all_time_ranked_matches,
		${UTC("LEAST(ranked.first_at, unranked.first_at)")} AS first_played_at,
		${UTC("GREATEST(ranked.last_at, unranked.last_at)")} AS last_played_at
	FROM ranked, unranked`;

const UNREGISTERED_MATCHES_SQL = `
	SELECT ${UNRANKED_COLUMNS}
	FROM unranked_matches
	WHERE ${IN_RANGE} AND (${UNREGISTERED_AS("player")} OR ${UNREGISTERED_AS("opponent")})`;

const UNREGISTERED_TOTALS_SQL = `
	SELECT 0 AS all_time_ranked_matches,
		${UTC("MIN(created_at)")} AS first_played_at,
		${UTC("MAX(created_at)")} AS last_played_at
	FROM unranked_matches
	WHERE ${UNREGISTERED_AS("player")} OR ${UNREGISTERED_AS("opponent")}`;

// Plain substring tests (position) rather than LIKE, so neither name needs escaping.
// Names of one or two letters would be "contained" in almost anything, so they only
// count when they contain the searched name.
const LOOKALIKES_SQL = `
	SELECT u.id, u.username, ${BANNED} AS banned
	FROM users AS u
	WHERE ($2::text IS NULL OR u.id <> $2::text)
		AND (
			position(lower($1) in lower(u.username)) > 0
			OR (char_length(u.username) >= 3 AND position(lower(u.username) in lower($1)) > 0)
		)
	ORDER BY u.username
	LIMIT $3`;

interface AccountRow {
	id: string;
	username: string;
	created_at: Date;
	email_verified_at: Date | null;
	discord_id: string | null;
	banned: boolean;
}

interface AccountHitRow extends AccountRow {
	matched_previous_name: string | null;
	last_played_at: Date | null;
}

interface UnrankedRow {
	at: Date;
	ban_list_name: string;
	player_names: string | null;
	opponent_names: string | null;
	player_ids: string | null;
	opponent_ids: string | null;
	player_clients: string | null;
	opponent_clients: string | null;
	winner_team: number;
}

interface RankedRow {
	at: Date;
	ban_list_name: string;
	opponent_names: string | null;
	opponent_ids: string | null;
	winner: boolean;
	client: string | null;
}

interface TotalsRow {
	all_time_ranked_matches: number;
	first_played_at: Date | null;
	last_played_at: Date | null;
}

export class PlayerInsightsPostgresRepository implements PlayerInsightsRepository {
	constructor(private readonly db: QueryableManager = dataSource) {}

	async searchAccounts(pattern: string, limit: number): Promise<AccountHit[]> {
		const rows = await this.rows<AccountHitRow>(SEARCH_ACCOUNTS_SQL, [pattern, limit]);
		return rows.map((row) => ({
			...toAccountFacts(row),
			lastPlayedAt: row.last_played_at,
			matchedPreviousName: row.matched_previous_name,
		}));
	}

	async searchUnregistered(
		pattern: string,
		since: Date,
		limit: number,
	): Promise<UnregisteredHit[]> {
		const rows = await this.rows<{
			name: string;
			games: number;
			last_played_at: Date;
			clients: string[] | null;
		}>(SEARCH_UNREGISTERED_SQL, [pattern, since.toISOString(), limit]);
		return rows.map((row) => ({
			name: row.name,
			games: row.games,
			lastPlayedAt: row.last_played_at,
			clients: row.clients ?? [],
		}));
	}

	async findAccount(id: string): Promise<AccountFacts | null> {
		const [row] = await this.rows<AccountRow>(FIND_ACCOUNT_SQL, [id]);
		return row ? toAccountFacts(row) : null;
	}

	async previousNames(id: string): Promise<{ name: string; changedAt: Date }[]> {
		const rows = await this.rows<{ name: string; changed_at: Date }>(PREVIOUS_NAMES_SQL, [id]);
		return rows.map((row) => ({ name: row.name, changedAt: row.changed_at }));
	}

	async signInSessions(id: string): Promise<SignInSession[]> {
		const rows = await this.rows<{ user_agent: string | null; last_at: Date }>(
			SIGN_IN_SESSIONS_SQL,
			[id],
		);
		return rows.map((row) => ({ userAgent: row.user_agent, lastAt: row.last_at }));
	}

	async accountMatches(
		id: string,
		range: ProfileRange,
	): Promise<{ ranked: RankedRecord[]; unranked: UnrankedRecord[] }> {
		const params = [id, range.from.toISOString(), range.to.toISOString()];
		const [ranked, unranked] = await Promise.all([
			this.rows<RankedRow>(ACCOUNT_RANKED_SQL, params),
			this.rows<UnrankedRow>(ACCOUNT_UNRANKED_SQL, params),
		]);
		return { ranked: ranked.map(toRankedRecord), unranked: unranked.map(toUnrankedRecord) };
	}

	async accountTotals(id: string): Promise<PlayTotals> {
		const [row] = await this.rows<TotalsRow>(ACCOUNT_TOTALS_SQL, [id]);
		return toTotals(row);
	}

	async unregisteredMatches(name: string, range: ProfileRange): Promise<UnrankedRecord[]> {
		const rows = await this.rows<UnrankedRow>(UNREGISTERED_MATCHES_SQL, [
			name,
			range.from.toISOString(),
			range.to.toISOString(),
		]);
		return rows.map(toUnrankedRecord);
	}

	async unregisteredTotals(name: string): Promise<PlayTotals> {
		const [row] = await this.rows<TotalsRow>(UNREGISTERED_TOTALS_SQL, [name]);
		return toTotals(row);
	}

	async lookalikes(name: string, excludeId: string | null, limit: number): Promise<Lookalike[]> {
		const rows = await this.rows<{ id: string; username: string; banned: boolean }>(
			LOOKALIKES_SQL,
			[name, excludeId, limit],
		);
		return rows.map((row) => ({ id: row.id, username: row.username, banned: row.banned }));
	}

	private async rows<T>(sql: string, params: unknown[]): Promise<T[]> {
		return (await this.db.query(sql, params)) as T[];
	}
}

function toAccountFacts(row: AccountRow): AccountFacts {
	return {
		id: row.id,
		username: row.username,
		createdAt: row.created_at,
		emailVerifiedAt: row.email_verified_at,
		discordId: row.discord_id,
		banned: row.banned,
	};
}

/** Every slot of a simple-array, empty ones included (clients stay aligned with names). */
function slots(value: string | null): string[] {
	return value ? value.split(",") : [];
}

function filled(value: string | null): string[] {
	return slots(value).filter((entry) => entry !== "");
}

function toRankedRecord(row: RankedRow): RankedRecord {
	return {
		at: row.at,
		banListName: row.ban_list_name,
		opponentNames: filled(row.opponent_names),
		opponentIds: filled(row.opponent_ids),
		won: row.winner,
		client: row.client,
	};
}

function toUnrankedRecord(row: UnrankedRow): UnrankedRecord {
	return {
		at: row.at,
		banListName: row.ban_list_name,
		playerNames: filled(row.player_names),
		opponentNames: filled(row.opponent_names),
		playerIds: filled(row.player_ids),
		opponentIds: filled(row.opponent_ids),
		playerClients: slots(row.player_clients),
		opponentClients: slots(row.opponent_clients),
		winnerTeam: row.winner_team,
	};
}

function toTotals(row: TotalsRow | undefined): PlayTotals {
	return {
		allTimeRankedMatches: row?.all_time_ranked_matches ?? 0,
		firstPlayedAt: row?.first_played_at ?? null,
		lastPlayedAt: row?.last_played_at ?? null,
	};
}
