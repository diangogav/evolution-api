import type { DonorCodeRepository } from "../../../../../src/modules/donations/domain/DonorCodeRepository";
import type {
	KofiDonation,
	KofiDonationRepository,
	KofiDonationStatus,
} from "../../../../../src/modules/donations/domain/KofiDonationRepository";
import type { TransactionRunner } from "../../../../../src/modules/donations/domain/TransactionRunner";

export class FakeDonations implements KofiDonationRepository {
	rows = new Map<string, KofiDonation>();

	async insertOnce(donation: KofiDonation): Promise<boolean> {
		if (this.rows.has(donation.transactionId)) return false;
		this.rows.set(donation.transactionId, donation);
		return true;
	}

	async findByTransactionId(id: string): Promise<KofiDonation | null> {
		return this.rows.get(id) ?? null;
	}

	async settle(
		id: string,
		outcome: { status: KofiDonationStatus; userId: string | null; grantedUntil: Date | null },
	): Promise<void> {
		const row = this.rows.get(id);
		if (row) this.rows.set(id, { ...row, ...outcome });
	}
}

export class FakeCodes implements DonorCodeRepository {
	byUser = new Map<string, string>();

	async findCodeByUserId(userId: string): Promise<string | null> {
		return this.byUser.get(userId) ?? null;
	}

	async findUserIdByCode(code: string): Promise<string | null> {
		return [...this.byUser].find(([, c]) => c === code)?.[0] ?? null;
	}

	async insert(userId: string, code: string): Promise<boolean> {
		if (this.byUser.has(userId) || [...this.byUser.values()].includes(code)) return false;
		this.byUser.set(userId, code);
		return true;
	}
}

export const noTransaction: TransactionRunner = { run: (work) => work({ query: async () => [] }) };

export const kofiData = (fields: Record<string, unknown>) =>
	JSON.stringify({
		verification_token: "secret",
		kofi_transaction_id: "tx-1",
		type: "Donation",
		amount: "5.00",
		currency: "USD",
		from_name: "Ana",
		email: "ana@example.com",
		message: "here is EVO-7K2M",
		...fields,
	});
