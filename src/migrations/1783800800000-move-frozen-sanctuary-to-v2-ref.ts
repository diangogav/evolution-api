import type { MigrationInterface, QueryRunner } from "typeorm";

export const FROZEN_SANCTUARY_OLD_REF = "playmats/frozen-sanctuary/";
export const FROZEN_SANCTUARY_NEW_REF = "playmats/frozen-sanctuary-v2/";

// The playmat was redrawn. The CDN serves a published ref with a one-year
// immutable cache, so the new art lives under a new ref and the same cosmetic
// row points at it: owners and loadouts keep their id and get the new image.
const MOVE = `UPDATE "cosmetics" SET "asset_ref" = $2, "updated_at" = now() WHERE "asset_ref" = $1`;

export class MoveFrozenSanctuaryToV2Ref1783800800000 implements MigrationInterface {
	name = "MoveFrozenSanctuaryToV2Ref1783800800000";

	async up(queryRunner: QueryRunner): Promise<void> {
		await queryRunner.query(MOVE, [FROZEN_SANCTUARY_OLD_REF, FROZEN_SANCTUARY_NEW_REF]);
	}

	async down(queryRunner: QueryRunner): Promise<void> {
		await queryRunner.query(MOVE, [FROZEN_SANCTUARY_NEW_REF, FROZEN_SANCTUARY_OLD_REF]);
	}
}
