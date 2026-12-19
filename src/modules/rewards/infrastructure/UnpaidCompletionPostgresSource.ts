import { cosmeticsDataSource } from "../../../cosmetics-data-source";
import { QueryableManager } from "../domain/EssenceLedgerRepository";
import { UnpaidCompletion, UnpaidCompletionSource } from "../domain/UnpaidCompletionSource";

const FIND_QUERY = `SELECT p.user_id AS "userId", p.mission_id AS "missionId", p.period_key AS "periodKey"
	FROM mission_progress p
	LEFT JOIN mission_claims c
		ON c.user_id = p.user_id AND c.mission_id = p.mission_id AND c.period_key = p.period_key
	WHERE p.completed_at IS NOT NULL AND c.user_id IS NULL AND p.period_key = ANY($1::text[])
	ORDER BY p.user_id, p.period_key, p.mission_id`;

export class UnpaidCompletionPostgresSource implements UnpaidCompletionSource {
	async find(periodKeys: string[], manager?: QueryableManager): Promise<UnpaidCompletion[]> {
		if (periodKeys.length === 0) return [];
		const runner = manager ?? cosmeticsDataSource;
		return (await runner.query(FIND_QUERY, [periodKeys])) as UnpaidCompletion[];
	}
}
