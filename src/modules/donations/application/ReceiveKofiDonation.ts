import { timingSafeEqual } from "node:crypto";

import { ForbiddenError } from "../../../shared/errors/ForbiddenError";
import { findDonorCode } from "../domain/DonorCode";
import type { DonorCodeRepository } from "../domain/DonorCodeRepository";
import { donorDaysFor } from "../domain/donorDays";
import { DONATION_TYPES, parseKofiPayload } from "../domain/kofiPayload";
import type { KofiDonationRepository, KofiDonationStatus } from "../domain/KofiDonationRepository";
import type { TransactionRunner } from "../domain/TransactionRunner";
import type { GrantDonationRewards } from "./GrantDonationRewards";

export type ReceiveKofiDonationResult = { status: KofiDonationStatus | "duplicate" };

const sameToken = (given: string, expected: string): boolean => {
	const a = Buffer.from(given);
	const b = Buffer.from(expected);
	return a.length === b.length && timingSafeEqual(a, b);
};

// One Ko-fi webhook delivery. Ko-fi may deliver the same transaction again: it is stored
// once and rewarded once. A donation that names no known donor code (or is not in USD)
// is kept as unmatched, for a person to assign with the assign-kofi-donation script.
export class ReceiveKofiDonation {
	constructor(
		private readonly verificationToken: string,
		private readonly donations: KofiDonationRepository,
		private readonly codes: Pick<DonorCodeRepository, "findUserIdByCode">,
		private readonly rewards: Pick<GrantDonationRewards, "run">,
		private readonly transactions: TransactionRunner,
	) {}

	async run(input: { data: string; now: Date }): Promise<ReceiveKofiDonationResult> {
		const payload = parseKofiPayload(input.data);
		if (!sameToken(payload.verificationToken, this.verificationToken)) {
			throw new ForbiddenError("Unknown Ko-fi verification token");
		}
		const { verificationToken: _, ...donation } = payload;

		const isDonation = (DONATION_TYPES as readonly string[]).includes(donation.type);
		const days = isDonation ? donorDaysFor(donation.amount, donation.currency) : null;
		const code = findDonorCode(donation.message);
		const userId =
			isDonation && days !== null && code ? await this.codes.findUserIdByCode(code) : null;

		return this.transactions.run(async (manager) => {
			const stored = await this.donations.insertOnce(
				{
					...donation,
					status: !isDonation ? "ignored" : "unmatched",
					userId: null,
					grantedUntil: null,
					receivedAt: input.now,
				},
				manager,
			);
			if (!stored) return { status: "duplicate" as const };
			if (!isDonation) return { status: "ignored" as const };
			if (!userId || days === null) return { status: "unmatched" as const };

			const rewards = await this.rewards.run({ userId, days, now: input.now }, manager);
			await this.donations.settle(
				donation.transactionId,
				{ status: "matched", userId, grantedUntil: rewards.donorUntil },
				manager,
			);
			return { status: "matched" as const };
		});
	}
}
