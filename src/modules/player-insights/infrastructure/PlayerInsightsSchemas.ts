import { t } from "elysia";

const isoTimestamp = (description: string) =>
	t.String({ description: `${description} (ISO 8601, UTC)` });

const count = (description: string) => t.Integer({ minimum: 0, description });

const RivalKindSchema = t.Union(
	[t.Literal("account"), t.Literal("bot"), t.Literal("unregistered")],
	{
		description:
			"account: a registered player. bot: a WindBot. unregistered: a guest or a classic client without account",
	},
);

const MatchClientSchema = t.Union([t.Literal("evoduel"), t.Literal("classic")], {
	description: "evoduel for the web client; classic for clients that do not tag their connection",
});

export const PlayerSearchSchema = t.Object({
	accounts: t.Array(
		t.Object({
			id: t.String(),
			username: t.String(),
			createdAt: isoTimestamp("Account creation"),
			banned: t.Boolean({ description: "Deleted by a ban or under an active ban" }),
			verified: t.Boolean({
				description: "Confirmed email, linked Discord, or created before the verification cutoff",
			}),
			lastPlayedAt: t.Union([isoTimestamp("Last ranked or recent unranked match"), t.Null()]),
			matchedPreviousName: t.Union([
				t.String({ description: "Former name that matched when the current one did not" }),
				t.Null(),
			]),
		}),
		{ description: "Up to 20 accounts, most recently active first" },
	),
	unregistered: t.Array(
		t.Object({
			name: t.String(),
			games: count("Unranked matches under this name in the last 30 days"),
			lastPlayedAt: isoTimestamp("Last unranked match under this name"),
			clients: t.Array(t.String(), { description: "Clients seen for this name" }),
		}),
		{ description: "Up to 20 names without account, WindBots left out, most recent first" },
	),
});

export const PlayerProfileSchema = t.Object({
	account: t.Union([
		t.Object({
			id: t.String(),
			username: t.String(),
			createdAt: isoTimestamp("Account creation"),
			banned: t.Boolean(),
			emailVerified: t.Boolean(),
			discordLinked: t.Boolean(),
			previousNames: t.Array(
				t.Object({ name: t.String(), changedAt: isoTimestamp("When the name was left") }),
				{ description: "Former names, newest first" },
			),
			signInClients: t.Array(
				t.Object({
					client: t.Union([
						t.Literal("MDPro3"),
						t.Literal("Android"),
						t.Literal("Web"),
						t.Literal("Other"),
					]),
					sessions: count("Sign-in sessions from this client"),
					lastAt: isoTimestamp("Last use of a session from this client"),
				}),
				{ description: "Clients the account signed in from, most used first" },
			),
		}),
		t.Null(),
	]),
	name: t.String({ description: "Account name, or the name looked up" }),
	from: isoTimestamp("Start of the range, inclusive"),
	to: isoTimestamp("End of the range, exclusive"),
	totals: t.Object({
		rankedMatches: count("Ranked games in the range, annulled excluded"),
		rankedWins: count("Ranked games won in the range"),
		unrankedMatches: count("Unranked matches in the range"),
		unrankedWins: count("Unranked matches won in the range"),
		allTimeRankedMatches: count("Ranked games ever, annulled excluded"),
		firstPlayedAt: t.Union([isoTimestamp("First match ever"), t.Null()]),
		lastPlayedAt: t.Union([isoTimestamp("Last match ever"), t.Null()]),
	}),
	byDay: t.Array(
		t.Object({
			date: t.String({ description: "UTC date, YYYY-MM-DD" }),
			rankedMatches: count("Ranked games that day"),
			unrankedMatches: count("Unranked matches that day"),
		}),
		{ description: "One entry per UTC date of the range, zero-filled" },
	),
	byFormat: t.Array(
		t.Object({
			banListName: t.String(),
			rankedMatches: count("Ranked games on this ban list"),
			unrankedMatches: count("Unranked matches on this ban list"),
			wins: count("Matches won on this ban list"),
		}),
		{ description: "Busiest first" },
	),
	byClient: t.Array(
		t.Object({ client: MatchClientSchema, matches: count("Matches from this client") }),
		{ description: "Busiest first" },
	),
	rivals: t.Array(
		t.Object({
			name: t.String(),
			userId: t.Union([t.String(), t.Null()]),
			kind: RivalKindSchema,
			matches: count("Matches against this rival"),
			wins: count("Matches won against this rival"),
		}),
		{ description: "Top 15 rivals by matches" },
	),
	recentMatches: t.Array(
		t.Object({
			at: isoTimestamp("When the match was recorded"),
			ranked: t.Boolean(),
			banListName: t.String(),
			rival: t.String(),
			rivalKind: RivalKindSchema,
			won: t.Boolean(),
			client: MatchClientSchema,
		}),
		{ description: "Last 25 matches, newest first" },
	),
	lookalikes: t.Array(t.Object({ id: t.String(), username: t.String(), banned: t.Boolean() }), {
		description: "Other accounts whose name contains this one or is contained in it",
	}),
});
