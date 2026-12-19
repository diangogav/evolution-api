import { essenceLedgerEntry } from "../domain/EssenceLedgerEntry";
import { EssenceLedgerRepository, QueryableManager } from "../domain/EssenceLedgerRepository";
import { Mission } from "../domain/Mission";
import { MissionClaimRepository } from "../domain/MissionClaimRepository";
import { DAILY_MISSIONS_PER_DAY } from "../domain/selectDailyMissions";

export const DAILY_BONUS_ESSENCE = 30;

export type MissionPayoutInput = {
	userId: string;
	mission: Mission;
	periodKey: string;
	/** The day's drawn daily missions: the bonus is paid when all of them are claimed. */
	dailyIds: string[];
};

export type MissionPayoutResult = {
	/** False when the mission was already paid for this period; nothing was written. */
	paid: boolean;
	/** Essence credited on top of the reward because this payout completed the day; 0 otherwise. */
	dailyBonus: number;
};

// The one way a mission pays: its claim row, its essence and, with the last daily of the
// day, the daily bonus. The claim row's unique key decides who pays: the worker when the
// mission completes or the player's claim, whichever inserts it first; the other writes
// nothing. A cosmetic reward is not granted here: only the claim grants it.
export class MissionPayout {
	constructor(
		private readonly claims: MissionClaimRepository,
		private readonly ledger: EssenceLedgerRepository,
	) {}

	async pay(input: MissionPayoutInput, manager: QueryableManager): Promise<MissionPayoutResult> {
		const { userId, mission, periodKey } = input;
		// Serializes the user's payouts in the period, so the bonus count sees every claim.
		await this.claims.lockUserPeriod(userId, periodKey, manager);
		const inserted = await this.claims.insert(userId, mission.id, periodKey, manager);
		if (inserted === "skipped") return { paid: false, dailyBonus: 0 };

		if (mission.reward.type === "essence") {
			await this.ledger.append(
				essenceLedgerEntry({
					userId,
					kind: "mission",
					referenceKey: `${mission.code}:${periodKey}`,
					delta: mission.reward.amount,
				}),
				manager,
			);
		}
		const dailyBonus = mission.period === "daily" ? await this.payDailyBonus(input, manager) : 0;
		return { paid: true, dailyBonus };
	}

	private async payDailyBonus(
		input: MissionPayoutInput,
		manager: QueryableManager,
	): Promise<number> {
		const claimed = await this.claims.countClaims(
			input.userId,
			input.dailyIds,
			input.periodKey,
			manager,
		);
		if (claimed < DAILY_MISSIONS_PER_DAY) return 0;
		const appended = await this.ledger.append(
			essenceLedgerEntry({
				userId: input.userId,
				kind: "daily_bonus",
				referenceKey: input.periodKey,
				delta: DAILY_BONUS_ESSENCE,
			}),
			manager,
		);
		return appended === "inserted" ? DAILY_BONUS_ESSENCE : 0;
	}
}
