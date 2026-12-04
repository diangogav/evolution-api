import type { MatchClient, PlayerMatch, RivalKind } from "./PlayerMatch";

export const PROFILE_DAYS = { default: 30, max: 365 } as const;

const DAY_MS = 86_400_000;
const TOP_RIVALS = 15;
const RECENT_MATCHES = 25;

export interface ProfileRange {
	readonly from: Date;
	readonly to: Date;
}

export interface PlayerActivity {
	totals: {
		rankedMatches: number;
		rankedWins: number;
		unrankedMatches: number;
		unrankedWins: number;
	};
	byDay: { date: string; rankedMatches: number; unrankedMatches: number }[];
	byFormat: { banListName: string; rankedMatches: number; unrankedMatches: number; wins: number }[];
	byClient: { client: MatchClient; matches: number }[];
	rivals: { name: string; userId: string | null; kind: RivalKind; matches: number; wins: number }[];
	recentMatches: {
		at: string;
		ranked: boolean;
		banListName: string;
		rival: string;
		rivalKind: RivalKind;
		won: boolean;
		client: MatchClient;
	}[];
}

export function profileRange(now: Date, days: number): ProfileRange {
	return { from: new Date(now.getTime() - days * DAY_MS), to: now };
}

export function buildPlayerActivity(
	matches: readonly PlayerMatch[],
	range: ProfileRange,
): PlayerActivity {
	const totals = { rankedMatches: 0, rankedWins: 0, unrankedMatches: 0, unrankedWins: 0 };
	const days = new Map(
		utcDates(range).map((date) => [date, { date, rankedMatches: 0, unrankedMatches: 0 }]),
	);
	const formats = new Map<string, PlayerActivity["byFormat"][number]>();
	const clients = new Map<MatchClient, number>();
	const rivals = new Map<string, PlayerActivity["rivals"][number]>();

	for (const match of matches) {
		if (match.ranked) {
			totals.rankedMatches++;
			if (match.won) totals.rankedWins++;
		} else {
			totals.unrankedMatches++;
			if (match.won) totals.unrankedWins++;
		}

		const day = days.get(match.at.toISOString().slice(0, 10));
		if (day) {
			if (match.ranked) day.rankedMatches++;
			else day.unrankedMatches++;
		}

		let format = formats.get(match.banListName);
		if (!format) {
			format = { banListName: match.banListName, rankedMatches: 0, unrankedMatches: 0, wins: 0 };
			formats.set(match.banListName, format);
		}
		if (match.ranked) format.rankedMatches++;
		else format.unrankedMatches++;
		if (match.won) format.wins++;

		clients.set(match.client, (clients.get(match.client) ?? 0) + 1);

		const key = match.rival.userId ?? `${match.rival.kind}|${match.rival.name}`;
		let rival = rivals.get(key);
		if (!rival) {
			rival = { ...match.rival, matches: 0, wins: 0 };
			rivals.set(key, rival);
		}
		rival.matches++;
		if (match.won) rival.wins++;
	}

	const formatTotal = (entry: PlayerActivity["byFormat"][number]) =>
		entry.rankedMatches + entry.unrankedMatches;

	return {
		totals,
		byDay: [...days.values()],
		byFormat: [...formats.values()].sort(
			(a, b) => formatTotal(b) - formatTotal(a) || a.banListName.localeCompare(b.banListName),
		),
		byClient: [...clients.entries()]
			.map(([client, count]) => ({ client, matches: count }))
			.sort((a, b) => b.matches - a.matches || a.client.localeCompare(b.client)),
		rivals: [...rivals.values()]
			.sort((a, b) => b.matches - a.matches || a.name.localeCompare(b.name))
			.slice(0, TOP_RIVALS),
		recentMatches: [...matches]
			.sort((a, b) => b.at.getTime() - a.at.getTime())
			.slice(0, RECENT_MATCHES)
			.map((match) => ({
				at: match.at.toISOString(),
				ranked: match.ranked,
				banListName: match.banListName,
				rival: match.rival.name,
				rivalKind: match.rival.kind,
				won: match.won,
				client: match.client,
			})),
	};
}

function utcDates(range: ProfileRange): string[] {
	const dates: string[] = [];
	const last = range.to.toISOString().slice(0, 10);
	let day = Date.UTC(
		range.from.getUTCFullYear(),
		range.from.getUTCMonth(),
		range.from.getUTCDate(),
	);
	for (;;) {
		const date = new Date(day).toISOString().slice(0, 10);
		dates.push(date);
		if (date >= last) return dates;
		day += DAY_MS;
	}
}
