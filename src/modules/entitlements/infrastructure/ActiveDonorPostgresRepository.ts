import { cosmeticsDataSource } from "../../../cosmetics-data-source";
import { CosmeticTier } from "../../catalog";
import { ActiveDonor, ActiveDonorRepository } from "../domain/ActiveDonorRepository";
import { GrantType } from "../domain/GrantType";

// Same rule as Entitlement.isActiveAt: no end, or an end still ahead. DISTINCT because a
// donor who gives again holds several overlapping tiers.
const FIND_ACTIVE_QUERY = `
	SELECT DISTINCT u.id AS "userId", u.username AS "username"
	FROM entitlements e
	JOIN users u ON u.id = e.user_id
	WHERE e.grant_type = $1
		AND e.grant_value = $2
		AND (e.expires_at IS NULL OR e.expires_at > $3)
		AND u.deleted_at IS NULL
	ORDER BY u.username`;

export class ActiveDonorPostgresRepository implements ActiveDonorRepository {
	async findActiveAt(at: Date): Promise<ActiveDonor[]> {
		return cosmeticsDataSource.query(FIND_ACTIVE_QUERY, [GrantType.TIER, CosmeticTier.DONOR, at]);
	}
}
