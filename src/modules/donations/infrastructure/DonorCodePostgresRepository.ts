import { cosmeticsDataSource } from "../../../cosmetics-data-source";
import type { DonorCodeRepository } from "../domain/DonorCodeRepository";

const FIND_BY_USER_QUERY = `SELECT code FROM donor_codes WHERE user_id = $1`;
const FIND_BY_CODE_QUERY = `SELECT user_id AS "userId" FROM donor_codes WHERE code = $1`;
// Both the user and the code are unique: a second code for a user, or a code another
// user holds, is skipped and the caller reads or tries again.
const INSERT_QUERY = `INSERT INTO donor_codes (user_id, code) VALUES ($1, $2)
	ON CONFLICT DO NOTHING RETURNING code`;

export class DonorCodePostgresRepository implements DonorCodeRepository {
	async findCodeByUserId(userId: string): Promise<string | null> {
		const rows = (await cosmeticsDataSource.query(FIND_BY_USER_QUERY, [userId])) as {
			code: string;
		}[];
		return rows[0]?.code ?? null;
	}

	async findUserIdByCode(code: string): Promise<string | null> {
		const rows = (await cosmeticsDataSource.query(FIND_BY_CODE_QUERY, [code])) as {
			userId: string;
		}[];
		return rows[0]?.userId ?? null;
	}

	async insert(userId: string, code: string): Promise<boolean> {
		const rows = (await cosmeticsDataSource.query(INSERT_QUERY, [userId, code])) as unknown[];
		return rows.length > 0;
	}
}
