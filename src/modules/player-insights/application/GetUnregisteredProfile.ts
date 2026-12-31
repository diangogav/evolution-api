import { NotFoundError } from "../../../shared/errors/NotFoundError";
import type { LoadBotRoster } from "../../bot-catalog";
import type { PlayerInsightsRepository } from "../domain/PlayerInsightsRepository";
import { unrankedMatch } from "../domain/PlayerMatch";
import { LOOKALIKE_LIMIT } from "../domain/PlayerSearch";
import {
	type PlayerProfileResult,
	profileResult,
	resolveProfileRange,
} from "./PlayerProfileResult";

export interface GetUnregisteredProfileInput {
	name: string;
	days?: number;
	now: Date;
}

/**
 * A player without account (a guest, or a classic client that did not sign in), known
 * only by the name shown in unranked matches. Anyone can take a free name, so the
 * profile is everything played under it, not proof of one person.
 */
export class GetUnregisteredProfile {
	constructor(
		private readonly repository: PlayerInsightsRepository,
		private readonly loadBotRoster: Pick<LoadBotRoster, "run">,
	) {}

	async run(input: GetUnregisteredProfileInput): Promise<PlayerProfileResult> {
		const range = resolveProfileRange(input.now, input.days);
		const identity = { kind: "unregistered", name: input.name } as const;
		const [records, bots] = await Promise.all([
			this.repository.unregisteredMatches(input.name, range),
			this.loadBotRoster.run(),
		]);
		const matches = records.flatMap((record) => unrankedMatch(record, identity, bots) ?? []);
		if (matches.length === 0) {
			throw new NotFoundError(`No unranked matches as ${input.name} in the range`);
		}

		const [totals, lookalikes] = await Promise.all([
			this.repository.unregisteredTotals(input.name),
			this.repository.lookalikes(input.name, null, LOOKALIKE_LIMIT),
		]);

		return profileResult({ account: null, name: input.name, range, matches, totals, lookalikes });
	}
}
