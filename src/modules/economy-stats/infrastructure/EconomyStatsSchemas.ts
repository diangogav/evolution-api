import { t } from "elysia";

const isoTimestamp = (description: string) =>
	t.String({ description: `${description} (ISO 8601, UTC)` });

const count = (description: string) => t.Integer({ minimum: 0, description });

export const EconomyStatsSchema = t.Object({
	from: isoTimestamp("Start of the range, inclusive"),
	to: isoTimestamp("End of the range, inclusive (the request time)"),
	range: t.Object({
		earned: count("Essence credited in the range"),
		spent: count("Essence debited in the range, as a positive number"),
		earners: count("Distinct users with at least one credit in the range"),
		spenders: count("Distinct users with at least one debit in the range"),
	}),
	byKind: t.Array(
		t.Object({
			kind: t.String({ description: "Essence ledger kind" }),
			earned: count("Essence credited by this kind"),
			spent: count("Essence debited by this kind, as a positive number"),
			users: count("Distinct users with a movement of this kind"),
		}),
		{ description: "Every kind with movements in the range, most earned first" },
	),
	byDay: t.Array(
		t.Object({
			date: t.String({ description: "UTC date (YYYY-MM-DD)" }),
			earned: count("Essence credited that day"),
			spent: count("Essence debited that day, as a positive number"),
		}),
		{ description: "Every UTC date the range touches, ascending, zero-filled" },
	),
	balances: t.Object(
		{
			total: t.Integer({ description: "Sum of every user's balance" }),
			holders: t.Array(
				t.Object({
					atLeast: t.Integer({ description: "Balance threshold" }),
					users: count("Users whose balance reaches the threshold"),
				}),
				{ description: "Ascending thresholds" },
			),
			holders500ActiveLast7Days: count(
				"Users with at least 500 essence and a ranked or unranked match in the last 7 days",
			),
			holders500OnEvoduelLast30Days: count(
				"Users with at least 500 essence who played on EvoDuel in the last 30 days",
			),
		},
		{ description: "All time, not bound to the range" },
	),
	store: t.Array(
		t.Object({
			cosmeticId: t.String(),
			name: t.String(),
			type: t.String({ description: "Cosmetic type" }),
			price: t.Integer({ minimum: 0, description: "Essence price" }),
			active: t.Boolean(),
			sales: count("Purchases in the range"),
			salesAllTime: count("Purchases ever"),
			lastSoldAt: t.Union([isoTimestamp("Latest purchase ever"), t.Null()]),
		}),
		{ description: "Every cosmetic with an essence price, best selling in the range first" },
	),
	buyers: t.Array(
		t.Object({
			userId: t.String(),
			username: t.Union([t.String(), t.Null()]),
			purchases: count("Purchases in the range"),
			spent: count("Essence spent on purchases in the range"),
			balance: t.Integer({ description: "Current balance" }),
			lastAt: isoTimestamp("Latest purchase in the range"),
		}),
		{ description: "Top buyers in the range by purchases, at most 25" },
	),
});
