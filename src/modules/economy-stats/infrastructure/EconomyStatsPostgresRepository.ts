import { runQuery } from "../../../shared/persistence/runQuery";
import type { EconomyFigures, EconomyQuery, EconomyStatsRepository } from "../domain/EconomyReport";

// The ledger, cosmetics and entitlements are API tables with `timestamptz` columns, while
// `matches` and `unranked_matches` are the duel server's naive timestamps holding UTC, so
// their bounds are converted to UTC wall time. `user_id` columns are varchar; `users.id`
// is compared as text so the join holds whatever its declared type.
// Parameters of the range queries: $1 range start, $2 range end (ISO strings).
const LEDGER_IN_RANGE = `created_at >= $1::timestamptz AND created_at <= $2::timestamptz`;

const DAILY_KIND_SQL = `
	SELECT to_char(created_at AT TIME ZONE 'UTC', 'YYYY-MM-DD') AS date,
		kind::text AS kind,
		COALESCE(SUM(delta) FILTER (WHERE delta > 0), 0)::bigint AS earned,
		COALESCE(-SUM(delta) FILTER (WHERE delta < 0), 0)::bigint AS spent
	FROM essence_ledger
	WHERE ${LEDGER_IN_RANGE}
	GROUP BY 1, 2`;

const KIND_USERS_SQL = `
	SELECT kind::text AS kind, COUNT(DISTINCT user_id)::int AS users
	FROM essence_ledger
	WHERE ${LEDGER_IN_RANGE}
	GROUP BY 1`;

const RANGE_PEOPLE_SQL = `
	SELECT COUNT(DISTINCT user_id) FILTER (WHERE delta > 0)::int AS earners,
		COUNT(DISTINCT user_id) FILTER (WHERE delta < 0)::int AS spenders
	FROM essence_ledger
	WHERE ${LEDGER_IN_RANGE}`;

const BALANCES_CTE = `balances AS (
		SELECT user_id, SUM(delta)::bigint AS balance
		FROM essence_ledger
		GROUP BY user_id
	)`;

const BALANCE_TOTAL_SQL = `
	SELECT COALESCE(SUM(delta), 0)::bigint AS total FROM essence_ledger`;

// $1 thresholds (int[]).
const HOLDERS_SQL = `
	WITH ${BALANCES_CTE}
	SELECT t.at_least::int AS at_least, COUNT(b.user_id)::int AS users
	FROM unnest($1::int[]) AS t(at_least)
	LEFT JOIN balances b ON b.balance >= t.at_least
	GROUP BY t.at_least`;

// Annulled ranked games still mean the player was there, so only deleted rows are left out.
// Unranked id columns are comma-separated text of registered players.
// $1 threshold, $2 window start (ISO string).
const ACTIVE_HOLDERS_SQL = `
	WITH ${BALANCES_CTE},
	active AS (
		SELECT m.user_id::text AS user_id
		FROM matches m
		WHERE m.deleted_at IS NULL
			AND m.created_at >= ($2::timestamptz AT TIME ZONE 'UTC')
		UNION
		SELECT ids.user_id
		FROM unranked_matches u
		CROSS JOIN LATERAL unnest(
			string_to_array(COALESCE(u.player_ids, '') || ',' || COALESCE(u.opponent_ids, ''), ',')
		) AS ids(user_id)
		WHERE u.created_at >= ($2::timestamptz AT TIME ZONE 'UTC')
	)
	SELECT COUNT(*)::int AS users
	FROM balances b
	WHERE b.balance >= $1::int
		AND b.user_id IN (SELECT user_id FROM active WHERE user_id <> '')`;

// Ranked rows carry their own player's client; an unranked side counts when any client
// on that side is EvoDuel, since the clients columns are per side, not per player.
// $1 threshold, $2 window start (ISO string).
const EVODUEL_HOLDERS_SQL = `
	WITH ${BALANCES_CTE},
	evoduel AS (
		SELECT m.user_id::text AS user_id
		FROM matches m
		WHERE m.deleted_at IS NULL
			AND m.client = 'evoduel'
			AND m.created_at >= ($2::timestamptz AT TIME ZONE 'UTC')
		UNION
		SELECT ids.user_id
		FROM unranked_matches u
		CROSS JOIN LATERAL unnest(string_to_array(COALESCE(u.player_ids, ''), ',')) AS ids(user_id)
		WHERE u.created_at >= ($2::timestamptz AT TIME ZONE 'UTC')
			AND COALESCE(u.player_clients, '') ~ '(^|,)evoduel(,|$)'
		UNION
		SELECT ids.user_id
		FROM unranked_matches u
		CROSS JOIN LATERAL unnest(string_to_array(COALESCE(u.opponent_ids, ''), ',')) AS ids(user_id)
		WHERE u.created_at >= ($2::timestamptz AT TIME ZONE 'UTC')
			AND COALESCE(u.opponent_clients, '') ~ '(^|,)evoduel(,|$)'
	)
	SELECT COUNT(*)::int AS users
	FROM balances b
	WHERE b.balance >= $1::int
		AND b.user_id IN (SELECT user_id FROM evoduel WHERE user_id <> '')`;

// A sale is a purchase entitlement whose grant value is the cosmetic id; `lastSoldAt` is
// the latest sale ever, like `salesAllTime`.
const STORE_SQL = `
	SELECT c.id::text AS cosmetic_id,
		c.display_name AS name,
		c.type::text AS type,
		c.essence_price AS price,
		c.active AS active,
		COUNT(e.id) FILTER (
			WHERE e.created_at >= $1::timestamptz AND e.created_at <= $2::timestamptz
		)::int AS sales,
		COUNT(e.id)::int AS sales_all_time,
		MAX(e.created_at) AS last_sold_at
	FROM cosmetics c
	LEFT JOIN entitlements e
		ON e.grant_value = c.id::text AND e.source = 'PURCHASE'
	WHERE c.essence_price IS NOT NULL
	GROUP BY c.id`;

// Purchases are the debits of kind `purchase`; the order matches `rankBuyers` so the
// limit keeps the same players the domain would. $3 limit.
const BUYERS_SQL = `
	WITH buyers AS (
		SELECT user_id,
			COUNT(*)::int AS purchases,
			(-SUM(delta))::bigint AS spent,
			MAX(created_at) AS last_at
		FROM essence_ledger
		WHERE kind = 'purchase' AND delta < 0 AND ${LEDGER_IN_RANGE}
		GROUP BY user_id
		ORDER BY purchases DESC, spent DESC, user_id COLLATE "C" ASC
		LIMIT $3::int
	)
	SELECT b.user_id, u.username, b.purchases, b.spent, b.last_at,
		(SELECT COALESCE(SUM(l.delta), 0) FROM essence_ledger l WHERE l.user_id = b.user_id)::bigint
			AS balance
	FROM buyers b
	LEFT JOIN users u ON u.id::text = b.user_id`;

interface DailyKindRow {
	date: string;
	kind: string;
	earned: string | number;
	spent: string | number;
}

interface KindUsersRow {
	kind: string;
	users: number;
}

interface PeopleRow {
	earners: number;
	spenders: number;
}

interface TotalRow {
	total: string | number;
}

interface HolderRow {
	at_least: number;
	users: number;
}

interface UsersRow {
	users: number;
}

interface StoreRow {
	cosmetic_id: string;
	name: string;
	type: string;
	price: number | string;
	active: boolean;
	sales: number;
	sales_all_time: number;
	last_sold_at: Date | string | null;
}

interface BuyerRow {
	user_id: string;
	username: string | null;
	purchases: number;
	spent: string | number;
	last_at: Date | string;
	balance: string | number;
}

export class EconomyStatsPostgresRepository implements EconomyStatsRepository {
	async read(query: EconomyQuery): Promise<EconomyFigures> {
		const bounds = [query.range.from.toISOString(), query.range.to.toISOString()];
		const [daily, kindUsers, [people], [total], holders, [active], [evoduel], store, buyers] =
			await Promise.all([
				runQuery<DailyKindRow>(DAILY_KIND_SQL, bounds),
				runQuery<KindUsersRow>(KIND_USERS_SQL, bounds),
				runQuery<PeopleRow>(RANGE_PEOPLE_SQL, bounds),
				runQuery<TotalRow>(BALANCE_TOTAL_SQL, []),
				runQuery<HolderRow>(HOLDERS_SQL, [[...query.holderThresholds]]),
				runQuery<UsersRow>(ACTIVE_HOLDERS_SQL, [
					query.activeHolderThreshold,
					query.activeSince.toISOString(),
				]),
				runQuery<UsersRow>(EVODUEL_HOLDERS_SQL, [
					query.activeHolderThreshold,
					query.evoduelSince.toISOString(),
				]),
				runQuery<StoreRow>(STORE_SQL, bounds),
				runQuery<BuyerRow>(BUYERS_SQL, [...bounds, query.buyersLimit]),
			]);

		return {
			daily: daily.map((row) => ({
				date: row.date,
				kind: row.kind,
				earned: Number(row.earned),
				spent: Number(row.spent),
			})),
			kindUsers: kindUsers.map((row) => ({ kind: row.kind, users: Number(row.users) })),
			earners: Number(people?.earners ?? 0),
			spenders: Number(people?.spenders ?? 0),
			balances: {
				total: Number(total?.total ?? 0),
				holders: holders.map((row) => ({
					atLeast: Number(row.at_least),
					users: Number(row.users),
				})),
				activeLast7Days: Number(active?.users ?? 0),
				onEvoduelLast30Days: Number(evoduel?.users ?? 0),
			},
			store: store.map((row) => ({
				cosmeticId: row.cosmetic_id,
				name: row.name,
				type: row.type,
				price: Number(row.price),
				active: row.active,
				sales: Number(row.sales),
				salesAllTime: Number(row.sales_all_time),
				lastSoldAt: row.last_sold_at === null ? null : new Date(row.last_sold_at),
			})),
			buyers: buyers.map((row) => ({
				userId: row.user_id,
				username: row.username,
				purchases: Number(row.purchases),
				spent: Number(row.spent),
				balance: Number(row.balance),
				lastAt: new Date(row.last_at),
			})),
		};
	}
}
