import { dataSource } from "../../../evolution-types/src/data-source";
import type { PublicArtRefs } from "../application/RefreshPublicCosmeticIndex";

/**
 * The badge folders of the live achievements. They are public like an active cosmetic:
 * the CDN serves a folder only when the public index lists it.
 */
export class AchievementBadgeRefs implements PublicArtRefs {
	async findArtRefs(): Promise<string[]> {
		const rows: Array<{ art: string }> = await dataSource.query(
			`SELECT DISTINCT art FROM achievements WHERE art IS NOT NULL AND deleted_at IS NULL`,
		);

		return rows.map((row) => row.art);
	}
}
