import type { MigrationInterface, QueryRunner } from "typeorm";

export const FROG_POND_OLD_REF = "playmats/frog-pond/";
export const FROG_POND_NEW_REF = "playmats/frog-pond-v2/";

// The playmat was redrawn. The CDN serves a published ref with a one-year
// immutable cache, so the new art lives under a new ref and the same cosmetic
// row points at it: owners and loadouts keep their id and get the new image.
const MOVE = `UPDATE "cosmetics" SET "asset_ref" = $2, "updated_at" = now() WHERE "asset_ref" = $1`;

export class MoveFrogPondToV2Ref1783800900000 implements MigrationInterface {
	name = "MoveFrogPondToV2Ref1783800900000";

	async up(queryRunner: QueryRunner): Promise<void> {
		await queryRunner.query(MOVE, [FROG_POND_OLD_REF, FROG_POND_NEW_REF]);
	}

	async down(queryRunner: QueryRunner): Promise<void> {
		await queryRunner.query(MOVE, [FROG_POND_NEW_REF, FROG_POND_OLD_REF]);
	}
}
