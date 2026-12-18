import { ConflictError } from "../../../shared/errors/ConflictError";
import { InvalidArgumentError } from "../../../shared/errors/InvalidArgumentError";
import { NotFoundError } from "../../../shared/errors/NotFoundError";
import { donorDaysFor } from "../domain/donorDays";
import type { KofiDonationRepository } from "../domain/KofiDonationRepository";
import type { TransactionRunner } from "../domain/TransactionRunner";
import type { DonationRewards, GrantDonationRewards } from "./GrantDonationRewards";

export type AssignKofiDonationInput = {
	readonly transactionId: string;
	readonly userId: string;
	/** Days of DONOR to give; needed only when the amount cannot be read (not USD). */
	readonly days?: number;
	readonly now: Date;
};

// Gives a stored donation that matched no player to the player a person found for it
// (by the Ko-fi name or email). A donation is rewarded once: a matched one is refused.
export class AssignKofiDonation {
	constructor(
		private readonly donations: KofiDonationRepository,
		private readonly rewards: Pick<GrantDonationRewards, "run">,
		private readonly transactions: TransactionRunner,
	) {}

	async run(input: AssignKofiDonationInput): Promise<DonationRewards> {
		return this.transactions.run(async (manager) => {
			const donation = await this.donations.findByTransactionId(input.transactionId, manager);
			if (!donation) throw new NotFoundError(`Ko-fi donation "${input.transactionId}" not found`);
			if (donation.status === "matched") throw new ConflictError("Ko-fi donation already rewarded");
			const days = input.days ?? donorDaysFor(donation.amount, donation.currency);
			if (!days || days <= 0)
				throw new InvalidArgumentError("Give the DONOR days for this donation");

			const rewards = await this.rewards.run(
				{ userId: input.userId, days, now: input.now },
				manager,
			);
			await this.donations.settle(
				input.transactionId,
				{ status: "matched", userId: input.userId, grantedUntil: rewards.donorUntil },
				manager,
			);
			return rewards;
		});
	}
}
