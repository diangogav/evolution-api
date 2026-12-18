import type { MigrationInterface, QueryRunner } from "typeorm";

/**
 * Donor codes (one per player, pasted in the Ko-fi message) and every Ko-fi webhook
 * delivery, kept once per transaction so a repeated delivery rewards nothing. A donation
 * outlives its player (ON DELETE SET NULL): it is a payment record.
 */
export class CreateKofiDonations1783900000000 implements MigrationInterface {
	name = "CreateKofiDonations1783900000000";

	async up(queryRunner: QueryRunner): Promise<void> {
		await queryRunner.query(
			`CREATE TABLE "donor_codes" ("user_id" character varying NOT NULL, "code" character varying(8) NOT NULL, "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), CONSTRAINT "PK_donor_codes" PRIMARY KEY ("user_id"), CONSTRAINT "UQ_donor_codes_code" UNIQUE ("code"))`,
		);
		await queryRunner.query(
			`ALTER TABLE "donor_codes" ADD CONSTRAINT "FK_donor_codes_user" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE NO ACTION`,
		);
		await queryRunner.query(
			`CREATE TABLE "kofi_donations" ("kofi_transaction_id" character varying NOT NULL, "type" character varying NOT NULL, "amount" numeric(12,2) NOT NULL, "currency" character varying(8) NOT NULL, "from_name" character varying, "email" character varying, "message" text, "status" character varying(16) NOT NULL, "user_id" character varying, "granted_until" TIMESTAMP WITH TIME ZONE, "received_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), CONSTRAINT "PK_kofi_donations" PRIMARY KEY ("kofi_transaction_id"), CONSTRAINT "CHK_kofi_donations_status" CHECK ("status" IN ('matched', 'unmatched', 'ignored')))`,
		);
		await queryRunner.query(
			`ALTER TABLE "kofi_donations" ADD CONSTRAINT "FK_kofi_donations_user" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE NO ACTION`,
		);
		await queryRunner.query(
			`CREATE INDEX "IDX_kofi_donations_status" ON "kofi_donations" ("status")`,
		);
	}

	async down(queryRunner: QueryRunner): Promise<void> {
		await queryRunner.query(`DROP TABLE "kofi_donations"`);
		await queryRunner.query(`DROP TABLE "donor_codes"`);
	}
}
