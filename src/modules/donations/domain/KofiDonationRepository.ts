import type { QueryableManager } from "../../../shared/persistence/QueryableManager";
import type { KofiPayload } from "./kofiPayload";

export const KOFI_DONATION_STATUSES = ["matched", "unmatched", "ignored"] as const;
export type KofiDonationStatus = (typeof KOFI_DONATION_STATUSES)[number];

export type KofiDonation = Omit<KofiPayload, "verificationToken"> & {
	readonly status: KofiDonationStatus;
	readonly userId: string | null;
	readonly grantedUntil: Date | null;
	readonly receivedAt: Date;
};

export interface KofiDonationRepository {
	/** Stores a delivery once per Ko-fi transaction; false when it was already stored. */
	insertOnce(donation: KofiDonation, manager?: QueryableManager): Promise<boolean>;
	findByTransactionId(
		transactionId: string,
		manager?: QueryableManager,
	): Promise<KofiDonation | null>;
	settle(
		transactionId: string,
		outcome: { status: KofiDonationStatus; userId: string | null; grantedUntil: Date | null },
		manager?: QueryableManager,
	): Promise<void>;
}
