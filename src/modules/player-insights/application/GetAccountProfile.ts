import { NotFoundError } from "../../../shared/errors/NotFoundError";
import type { PlayerInsightsRepository } from "../domain/PlayerInsightsRepository";
import { type PlayerMatch, rankedMatch, unrankedMatch } from "../domain/PlayerMatch";
import { LOOKALIKE_LIMIT } from "../domain/PlayerSearch";
import { summarizeSignInClients } from "../domain/SignInClient";
import {
	type PlayerProfileResult,
	profileResult,
	resolveProfileRange,
} from "./PlayerProfileResult";

export interface GetAccountProfileInput {
	id: string;
	days?: number;
	now: Date;
}

export class GetAccountProfile {
	constructor(private readonly repository: PlayerInsightsRepository) {}

	async run(input: GetAccountProfileInput): Promise<PlayerProfileResult> {
		const range = resolveProfileRange(input.now, input.days);
		const account = await this.repository.findAccount(input.id);
		if (!account) throw new NotFoundError(`Account ${input.id} not found`);

		const [previousNames, sessions, records, totals, lookalikes] = await Promise.all([
			this.repository.previousNames(account.id),
			this.repository.signInSessions(account.id),
			this.repository.accountMatches(account.id, range),
			this.repository.accountTotals(account.id),
			this.repository.lookalikes(account.username, account.id, LOOKALIKE_LIMIT),
		]);
		const identity = { kind: "account", id: account.id } as const;
		const matches: PlayerMatch[] = [
			...records.ranked.map(rankedMatch),
			...records.unranked.flatMap((record) => unrankedMatch(record, identity) ?? []),
		];

		return profileResult({
			account: {
				id: account.id,
				username: account.username,
				createdAt: account.createdAt.toISOString(),
				banned: account.banned,
				emailVerified: account.emailVerifiedAt !== null,
				discordLinked: account.discordId !== null,
				previousNames: previousNames.map((entry) => ({
					name: entry.name,
					changedAt: entry.changedAt.toISOString(),
				})),
				signInClients: summarizeSignInClients(sessions),
			},
			name: account.username,
			range,
			matches,
			totals,
			lookalikes,
		});
	}
}
