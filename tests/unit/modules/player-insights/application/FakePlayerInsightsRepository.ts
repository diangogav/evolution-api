import type {
	AccountFacts,
	AccountHit,
	Lookalike,
	PlayerInsightsRepository,
	PlayTotals,
	UnregisteredHit,
} from "../../../../../src/modules/player-insights/domain/PlayerInsightsRepository";
import type {
	RankedRecord,
	UnrankedRecord,
} from "../../../../../src/modules/player-insights/domain/PlayerMatch";
import type { ProfileRange } from "../../../../../src/modules/player-insights/domain/PlayerProfile";
import type { SignInSession } from "../../../../../src/modules/player-insights/domain/SignInClient";

const NO_TOTALS: PlayTotals = { allTimeRankedMatches: 0, firstPlayedAt: null, lastPlayedAt: null };

export class FakePlayerInsightsRepository implements PlayerInsightsRepository {
	accountHits: AccountHit[] = [];
	unregisteredHits: UnregisteredHit[] = [];
	accounts: AccountFacts[] = [];
	names: { name: string; changedAt: Date }[] = [];
	sessions: SignInSession[] = [];
	ranked: RankedRecord[] = [];
	unranked: UnrankedRecord[] = [];
	totals: PlayTotals = NO_TOTALS;
	similar: Lookalike[] = [];
	readonly calls: { method: string; args: unknown[] }[] = [];

	async searchAccounts(pattern: string, limit: number): Promise<AccountHit[]> {
		this.calls.push({ method: "searchAccounts", args: [pattern, limit] });
		return this.accountHits;
	}

	async searchUnregistered(
		pattern: string,
		since: Date,
		limit: number,
	): Promise<UnregisteredHit[]> {
		this.calls.push({ method: "searchUnregistered", args: [pattern, since, limit] });
		return this.unregisteredHits;
	}

	async findAccount(id: string): Promise<AccountFacts | null> {
		return this.accounts.find((account) => account.id === id) ?? null;
	}

	async previousNames(): Promise<{ name: string; changedAt: Date }[]> {
		return this.names;
	}

	async signInSessions(): Promise<SignInSession[]> {
		return this.sessions;
	}

	async accountMatches(
		id: string,
		range: ProfileRange,
	): Promise<{ ranked: RankedRecord[]; unranked: UnrankedRecord[] }> {
		this.calls.push({ method: "accountMatches", args: [id, range] });
		return { ranked: this.ranked, unranked: this.unranked };
	}

	async accountTotals(): Promise<PlayTotals> {
		return this.totals;
	}

	async unregisteredMatches(name: string, range: ProfileRange): Promise<UnrankedRecord[]> {
		this.calls.push({ method: "unregisteredMatches", args: [name, range] });
		return this.unranked;
	}

	async unregisteredTotals(): Promise<PlayTotals> {
		return this.totals;
	}

	async lookalikes(name: string, excludeId: string | null, limit: number): Promise<Lookalike[]> {
		this.calls.push({ method: "lookalikes", args: [name, excludeId, limit] });
		return this.similar;
	}
}
