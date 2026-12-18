import { describe, expect, it } from "bun:test";

import { AssignKofiDonation } from "../../../../../src/modules/donations/application/AssignKofiDonation";
import { ConflictError } from "../../../../../src/shared/errors/ConflictError";
import { InvalidArgumentError } from "../../../../../src/shared/errors/InvalidArgumentError";
import { NotFoundError } from "../../../../../src/shared/errors/NotFoundError";
import { FakeDonations, noTransaction } from "./fakes";

const NOW = new Date("2026-12-18T12:00:00.000Z");

function setup(currency = "USD") {
	const donations = new FakeDonations();
	donations.rows.set("tx-1", {
		transactionId: "tx-1",
		type: "Donation",
		amount: 10,
		currency,
		fromName: "Ana",
		email: null,
		message: null,
		status: "unmatched",
		userId: null,
		grantedUntil: null,
		receivedAt: NOW,
	});
	const rewarded: number[] = [];
	const rewards = {
		run: async (input: { days: number }) => {
			rewarded.push(input.days);
			return { cosmeticIds: [], donorUntil: null };
		},
	};
	return { donations, rewarded, assign: new AssignKofiDonation(donations, rewards, noTransaction) };
}

describe("AssignKofiDonation", () => {
	it("gives an unmatched donation to a player, once", async () => {
		const { donations, rewarded, assign } = setup();

		await assign.run({ transactionId: "tx-1", userId: "user-9", now: NOW });

		expect(rewarded).toEqual([60]);
		expect(donations.rows.get("tx-1")).toMatchObject({ status: "matched", userId: "user-9" });
		await expect(assign.run({ transactionId: "tx-1", userId: "user-9", now: NOW })).rejects.toThrow(
			ConflictError,
		);
	});

	it("needs the days for a donation in another currency", async () => {
		const { rewarded, assign } = setup("EUR");

		await expect(assign.run({ transactionId: "tx-1", userId: "user-9", now: NOW })).rejects.toThrow(
			InvalidArgumentError,
		);
		await assign.run({ transactionId: "tx-1", userId: "user-9", days: 45, now: NOW });
		expect(rewarded).toEqual([45]);
	});

	it("fails for an unknown transaction", async () => {
		const { assign } = setup();
		await expect(assign.run({ transactionId: "nope", userId: "user-9", now: NOW })).rejects.toThrow(
			NotFoundError,
		);
	});
});
