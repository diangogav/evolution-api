import { InvalidArgumentError } from "../../../shared/errors/InvalidArgumentError";
import type { LoadBotRoster } from "../../bot-catalog";
import { isVerifiedAccount } from "../../user";
import type { PlayerInsightsRepository } from "../domain/PlayerInsightsRepository";
import {
	containsPattern,
	normalizeSearchQuery,
	SEARCH_LIMIT,
	SEARCH_QUERY_LENGTH,
	UNREGISTERED_SEARCH_DAYS,
} from "../domain/PlayerSearch";

const DAY_MS = 86_400_000;

export interface SearchPlayersInput {
	q: string;
	now: Date;
}

export interface SearchPlayersResult {
	accounts: {
		id: string;
		username: string;
		createdAt: string;
		banned: boolean;
		verified: boolean;
		lastPlayedAt: string | null;
		matchedPreviousName: string | null;
	}[];
	unregistered: { name: string; games: number; lastPlayedAt: string; clients: string[] }[];
}

export class SearchPlayers {
	constructor(
		private readonly repository: PlayerInsightsRepository,
		private readonly verifiedCutoff: Date | null,
		private readonly loadBotRoster: Pick<LoadBotRoster, "run">,
	) {}

	async run(input: SearchPlayersInput): Promise<SearchPlayersResult> {
		const query = normalizeSearchQuery(input.q);
		if (query === null) {
			throw new InvalidArgumentError(
				`q must be between ${SEARCH_QUERY_LENGTH.min} and ${SEARCH_QUERY_LENGTH.max} characters`,
			);
		}
		const pattern = containsPattern(query);
		const since = new Date(input.now.getTime() - UNREGISTERED_SEARCH_DAYS * DAY_MS);
		// Bots are filtered after the query, so it asks for twice the room.
		const [accounts, unregistered, bots] = await Promise.all([
			this.repository.searchAccounts(pattern, SEARCH_LIMIT),
			this.repository.searchUnregistered(pattern, since, SEARCH_LIMIT * 2),
			this.loadBotRoster.run(),
		]);

		return {
			accounts: accounts.map((account) => ({
				id: account.id,
				username: account.username,
				createdAt: account.createdAt.toISOString(),
				banned: account.banned,
				verified: isVerifiedAccount(account, this.verifiedCutoff),
				lastPlayedAt: account.lastPlayedAt?.toISOString() ?? null,
				matchedPreviousName: account.matchedPreviousName,
			})),
			unregistered: unregistered
				.filter((hit) => !(hit.clients.every((client) => client === "") && bots.has(hit.name)))
				.slice(0, SEARCH_LIMIT)
				.map((hit) => ({
					name: hit.name,
					games: hit.games,
					lastPlayedAt: hit.lastPlayedAt.toISOString(),
					clients: [...new Set(hit.clients.map((client) => client || "classic"))].sort(),
				})),
		};
	}
}
