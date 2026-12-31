import type { BotRoster } from "../../bot-catalog";

export const RIVAL_KINDS = ["account", "bot", "unregistered"] as const;
export type RivalKind = (typeof RIVAL_KINDS)[number];

export const MATCH_CLIENTS = ["evoduel", "classic"] as const;
/** "classic" covers every client that does not tag its connection (MDPro3, EDOPro...). */
export type MatchClient = (typeof MATCH_CLIENTS)[number];

/** One team of a match as the duel server stores it: names, the registered ids, clients. */
export interface MatchSide {
	readonly names: readonly string[];
	/** Only registered players carry an id, so this is not aligned with `names`. */
	readonly ids: readonly string[];
	/** Aligned with `names`; an empty entry is a player that sent no client. */
	readonly clients: readonly string[];
}

export interface Rival {
	readonly name: string;
	readonly userId: string | null;
	readonly kind: RivalKind;
}

/** A ranked row: one per player, read from that player's side. */
export interface RankedRecord {
	readonly at: Date;
	readonly banListName: string;
	readonly opponentNames: readonly string[];
	readonly opponentIds: readonly string[];
	readonly won: boolean;
	readonly client: string | null;
}

/** An unranked row: one per match; the player side is team 0, the opponent side team 1. */
export interface UnrankedRecord {
	readonly at: Date;
	readonly banListName: string;
	readonly playerNames: readonly string[];
	readonly opponentNames: readonly string[];
	readonly playerIds: readonly string[];
	readonly opponentIds: readonly string[];
	readonly playerClients: readonly string[];
	readonly opponentClients: readonly string[];
	readonly winnerTeam: number;
}

export type PlayerIdentity =
	| { readonly kind: "account"; readonly id: string }
	| { readonly kind: "unregistered"; readonly name: string };

export interface PlayerMatch {
	readonly at: Date;
	readonly ranked: boolean;
	readonly banListName: string;
	readonly rival: Rival;
	readonly won: boolean;
	readonly client: MatchClient;
}

export function classifyRival(side: MatchSide, bots: BotRoster): Rival {
	const name = side.names.join(" & ");
	if (side.ids.length > 0) {
		return {
			name,
			userId: side.ids.length === 1 && side.names.length === 1 ? (side.ids[0] ?? null) : null,
			kind: "account",
		};
	}
	const sentNoClient = side.clients.every((client) => client === "");
	const isBot = sentNoClient && side.names.length > 0 && side.names.every((name) => bots.has(name));
	return { name, userId: null, kind: isBot ? "bot" : "unregistered" };
}

export function rankedMatch(record: RankedRecord, bots: BotRoster): PlayerMatch {
	return {
		at: record.at,
		ranked: true,
		banListName: record.banListName,
		rival: classifyRival(
			{ names: record.opponentNames, ids: record.opponentIds, clients: [] },
			bots,
		),
		won: record.won,
		client: record.client === "evoduel" ? "evoduel" : "classic",
	};
}

/** The match from the given player's side, or null when the player is not in it. */
export function unrankedMatch(
	record: UnrankedRecord,
	player: PlayerIdentity,
	bots: BotRoster,
): PlayerMatch | null {
	const team0: MatchSide = {
		names: record.playerNames,
		ids: record.playerIds,
		clients: record.playerClients,
	};
	const team1: MatchSide = {
		names: record.opponentNames,
		ids: record.opponentIds,
		clients: record.opponentClients,
	};
	const team = isOnSide(team0, player) ? 0 : isOnSide(team1, player) ? 1 : null;
	if (team === null) return null;
	const [own, other] = team === 0 ? [team0, team1] : [team1, team0];

	return {
		at: record.at,
		ranked: false,
		banListName: record.banListName,
		rival: classifyRival(other, bots),
		won: record.winnerTeam === team,
		client: own.clients.includes("evoduel") ? "evoduel" : "classic",
	};
}

// An unregistered player is known by name only, and only on a side without ids: an
// account can show the same name in a room, and that game belongs to the account.
function isOnSide(side: MatchSide, player: PlayerIdentity): boolean {
	if (player.kind === "account") return side.ids.includes(player.id);
	return side.ids.length === 0 && side.names.includes(player.name);
}
