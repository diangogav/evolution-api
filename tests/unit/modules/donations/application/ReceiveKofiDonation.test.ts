import { describe, expect, it } from "bun:test";

import { ReceiveKofiDonation } from "../../../../../src/modules/donations/application/ReceiveKofiDonation";
import { ForbiddenError } from "../../../../../src/shared/errors/ForbiddenError";
import { FakeCodes, FakeDonations, kofiData, noTransaction } from "./fakes";

const NOW = new Date("2026-12-18T12:00:00.000Z");
const UNTIL = new Date("2027-01-17T12:00:00.000Z");

function setup() {
	const donations = new FakeDonations();
	const codes = new FakeCodes();
	codes.byUser.set("user-1", "EVO-7K2M");
	const rewarded: { userId: string; days: number }[] = [];
	const rewards = {
		run: async (input: { userId: string; days: number }) => {
			rewarded.push({ userId: input.userId, days: input.days });
			return { cosmeticIds: ["thor"], donorUntil: UNTIL };
		},
	};
	const receive = new ReceiveKofiDonation("secret", donations, codes, rewards, noTransaction);
	return { donations, rewarded, receive };
}

describe("ReceiveKofiDonation", () => {
	it("rewards the player whose donor code is in the message, once per transaction", async () => {
		const { donations, rewarded, receive } = setup();

		expect(await receive.run({ data: kofiData({ amount: "15.00" }), now: NOW })).toEqual({
			status: "matched",
		});
		expect(await receive.run({ data: kofiData({ amount: "15.00" }), now: NOW })).toEqual({
			status: "duplicate",
		});

		expect(rewarded).toEqual([{ userId: "user-1", days: 90 }]);
		expect(donations.rows.get("tx-1")).toMatchObject({
			status: "matched",
			userId: "user-1",
			grantedUntil: UNTIL,
		});
	});

	it("refuses a call without Ko-fi's token and stores nothing", async () => {
		const { donations, receive } = setup();

		await expect(
			receive.run({ data: kofiData({ verification_token: "wrong" }), now: NOW }),
		).rejects.toThrow(ForbiddenError);
		expect(donations.rows.size).toBe(0);
	});

	it("keeps a donation without a known code, or not in USD, as unmatched", async () => {
		const { donations, rewarded, receive } = setup();

		await receive.run({
			data: kofiData({ kofi_transaction_id: "a", message: "thanks!" }),
			now: NOW,
		});
		await receive.run({
			data: kofiData({ kofi_transaction_id: "b", message: "EVO-ZZZZ" }),
			now: NOW,
		});
		await receive.run({ data: kofiData({ kofi_transaction_id: "c", currency: "EUR" }), now: NOW });

		expect(rewarded).toEqual([]);
		expect([...donations.rows.values()].map((row) => row.status)).toEqual([
			"unmatched",
			"unmatched",
			"unmatched",
		]);
	});

	it("records shop orders and commissions without rewarding them", async () => {
		const { donations, rewarded, receive } = setup();

		expect(await receive.run({ data: kofiData({ type: "Shop Order" }), now: NOW })).toEqual({
			status: "ignored",
		});

		expect(rewarded).toEqual([]);
		expect(donations.rows.get("tx-1")?.status).toBe("ignored");
	});
});
