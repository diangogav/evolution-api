import { cosmeticsDataSource } from "../../../cosmetics-data-source";
import type { QueryableManager } from "../../../shared/persistence/QueryableManager";
import type {
	KofiDonation,
	KofiDonationRepository,
	KofiDonationStatus,
} from "../domain/KofiDonationRepository";

const INSERT_ONCE_QUERY = `INSERT INTO kofi_donations
	(kofi_transaction_id, type, amount, currency, from_name, email, message, status, user_id, granted_until, received_at)
	VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)
	ON CONFLICT (kofi_transaction_id) DO NOTHING RETURNING kofi_transaction_id`;

const FIND_QUERY = `SELECT kofi_transaction_id AS "transactionId", type, amount::float8 AS amount, currency,
	from_name AS "fromName", email, message, status, user_id AS "userId",
	granted_until AS "grantedUntil", received_at AS "receivedAt"
	FROM kofi_donations WHERE kofi_transaction_id = $1`;

const SETTLE_QUERY = `UPDATE kofi_donations SET status = $2, user_id = $3, granted_until = $4
	WHERE kofi_transaction_id = $1`;

export class KofiDonationPostgresRepository implements KofiDonationRepository {
	async insertOnce(donation: KofiDonation, manager?: QueryableManager): Promise<boolean> {
		const rows = (await this.runner(manager).query(INSERT_ONCE_QUERY, [
			donation.transactionId,
			donation.type,
			donation.amount,
			donation.currency,
			donation.fromName,
			donation.email,
			donation.message,
			donation.status,
			donation.userId,
			donation.grantedUntil,
			donation.receivedAt,
		])) as unknown[];
		return rows.length > 0;
	}

	async findByTransactionId(
		transactionId: string,
		manager?: QueryableManager,
	): Promise<KofiDonation | null> {
		const rows = (await this.runner(manager).query(FIND_QUERY, [transactionId])) as KofiDonation[];
		return rows[0] ?? null;
	}

	async settle(
		transactionId: string,
		outcome: { status: KofiDonationStatus; userId: string | null; grantedUntil: Date | null },
		manager?: QueryableManager,
	): Promise<void> {
		await this.runner(manager).query(SETTLE_QUERY, [
			transactionId,
			outcome.status,
			outcome.userId,
			outcome.grantedUntil,
		]);
	}

	private runner(manager?: QueryableManager): QueryableManager {
		return manager ?? (cosmeticsDataSource as unknown as QueryableManager);
	}
}
