import { t } from "elysia";

const isoTimestamp = (description: string) =>
	t.String({ description: `${description} (ISO 8601, UTC)` });

const count = (description: string) => t.Integer({ minimum: 0, description });

export const ActivityPeriodSchema = t.Union(
	[t.Literal("day"), t.Literal("week"), t.Literal("month")],
	{
		description: "Bucket size; buckets are UTC and weeks start on Monday",
	},
);

export const ActivityStatsSchema = t.Object({
	period: ActivityPeriodSchema,
	from: isoTimestamp("Start of the first bucket, inclusive"),
	to: isoTimestamp("End of the current bucket, exclusive"),
	buckets: t.Array(
		t.Object({
			start: isoTimestamp("Bucket start"),
			newUsers: count("Accounts created in the bucket and not deleted"),
			activePlayers: count("Distinct users who played at least one ranked or unranked match"),
			rankedMatches: count("Ranked games that are not annulled or deleted"),
			unrankedMatches: count("Unranked matches"),
			evoduelRankedMatches: count("Ranked games with at least one EvoDuel player"),
			evoduelUnrankedMatches: count("Unranked matches with at least one EvoDuel player"),
		}),
		{ description: "One entry per bucket, ascending, zero-filled" },
	),
	byBanList: t.Array(
		t.Object({
			start: isoTimestamp("Bucket start"),
			banListName: t.String(),
			rankedMatches: count("Ranked games on this ban list"),
			unrankedMatches: count("Unranked matches on this ban list"),
		}),
		{ description: "Ban lists with at least one match, ascending by bucket, busiest first" },
	),
});

const pulseWindow = (description: string) =>
	t.Object(
		{
			start: isoTimestamp("Start of the window, inclusive"),
			end: isoTimestamp(
				"End of the window, exclusive: now, or the same point of the previous period",
			),
			newUsers: count("Accounts created in the window and not deleted"),
			activePlayers: count("Distinct users who played at least one ranked or unranked match"),
			rankedMatches: count("Ranked games that are not annulled or deleted"),
			unrankedMatches: count("Unranked matches"),
			evoduelRankedMatches: count("Ranked games with at least one EvoDuel player"),
			evoduelUnrankedMatches: count("Unranked matches with at least one EvoDuel player"),
			evoduelUnrankedVsBots: count("EvoDuel unranked matches where one side is a WindBot"),
		},
		{ description },
	);

export const PulsePeriodSchema = t.Union(
	[t.Literal("day"), t.Literal("week"), t.Literal("month")],
	{ description: "Day from UTC midnight, week from Monday, or calendar month" },
);

export const ActivityPulseSchema = t.Object({
	now: isoTimestamp("Moment the counts were taken"),
	period: PulsePeriodSchema,
	current: pulseWindow("From the start of the current period until now"),
	previous: pulseWindow("The previous period, cut at the same point"),
	byBanList: t.Array(
		t.Object({
			banListName: t.String(),
			rankedMatches: count("Ranked games in the current period on this ban list"),
			unrankedMatches: count("Unranked matches in the current period on this ban list"),
		}),
		{ description: "Ban lists played in the current period, busiest first" },
	),
});

export const HourlyActivitySchema = t.Object({
	from: isoTimestamp("Start of the range, inclusive"),
	to: isoTimestamp("End of the range, exclusive"),
	timeZone: t.String({ description: "IANA time zone of the hours and weekdays" }),
	banLists: t.Array(
		t.Object({
			banListName: t.String(),
			rankedMatches: count("Ranked games in the range"),
			unrankedMatches: count("Unranked matches in the range"),
			hours: t.Array(
				t.Object({
					hour: t.Integer({ minimum: 0, maximum: 23 }),
					rankedMatches: count("Ranked games that started in this hour"),
					unrankedMatches: count("Unranked matches in this hour"),
					players: count("Distinct ranked players in this hour over the range"),
				}),
				{ description: "24 entries, zero-filled" },
			),
			weekdays: t.Array(
				t.Object({
					weekday: t.Integer({ minimum: 1, maximum: 7, description: "ISO weekday, 1 is Monday" }),
					rankedMatches: count("Ranked games on this weekday"),
					unrankedMatches: count("Unranked matches on this weekday"),
				}),
				{ description: "7 entries, Monday first, zero-filled" },
			),
		}),
		{ description: "Ban lists with at least one match, busiest first" },
	),
});
