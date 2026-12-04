import type { RankedRecord, UnrankedRecord } from "./PlayerMatch";
import type { ProfileRange } from "./PlayerProfile";
import type { SignInSession } from "./SignInClient";

export interface AccountFacts {
	readonly id: string;
	readonly username: string;
	readonly createdAt: Date;
	readonly emailVerifiedAt: Date | null;
	readonly discordId: string | null;
	/** Soft-deleted by a ban, or under a ban that has not expired. */
	readonly banned: boolean;
}

export interface AccountHit extends AccountFacts {
	readonly lastPlayedAt: Date | null;
	/** The former name that matched when the current one did not. */
	readonly matchedPreviousName: string | null;
}

export interface UnregisteredHit {
	readonly name: string;
	readonly games: number;
	readonly lastPlayedAt: Date;
	/** Clients the name's side sent; an empty entry is a client that sent none. */
	readonly clients: readonly string[];
}

export interface PlayTotals {
	readonly allTimeRankedMatches: number;
	readonly firstPlayedAt: Date | null;
	readonly lastPlayedAt: Date | null;
}

export interface Lookalike {
	readonly id: string;
	readonly username: string;
	readonly banned: boolean;
}

export interface PlayerInsightsRepository {
	searchAccounts(pattern: string, limit: number): Promise<AccountHit[]>;
	searchUnregistered(pattern: string, since: Date, limit: number): Promise<UnregisteredHit[]>;
	findAccount(id: string): Promise<AccountFacts | null>;
	previousNames(id: string): Promise<{ name: string; changedAt: Date }[]>;
	signInSessions(id: string): Promise<SignInSession[]>;
	accountMatches(
		id: string,
		range: ProfileRange,
	): Promise<{ ranked: RankedRecord[]; unranked: UnrankedRecord[] }>;
	accountTotals(id: string): Promise<PlayTotals>;
	unregisteredMatches(name: string, range: ProfileRange): Promise<UnrankedRecord[]>;
	unregisteredTotals(name: string): Promise<PlayTotals>;
	/** Other accounts whose name contains this one or is contained in it. */
	lookalikes(name: string, excludeId: string | null, limit: number): Promise<Lookalike[]>;
}
