import { describe, expect, it } from "bun:test";

import { parseKofiPayload } from "../../../../../src/modules/donations/domain/kofiPayload";
import { InvalidArgumentError } from "../../../../../src/shared/errors/InvalidArgumentError";

describe("parseKofiPayload", () => {
	it("reads the fields Ko-fi sends", () => {
		const payload = parseKofiPayload(
			JSON.stringify({
				verification_token: "tok",
				kofi_transaction_id: "tx-1",
				type: "Donation",
				amount: "10.00",
				currency: "USD",
				from_name: "Ana",
				email: "ana@example.com",
				message: "EVO-7K2M",
			}),
		);
		expect(payload).toEqual({
			verificationToken: "tok",
			transactionId: "tx-1",
			type: "Donation",
			amount: 10,
			currency: "USD",
			fromName: "Ana",
			email: "ana@example.com",
			message: "EVO-7K2M",
		});
	});

	it("refuses data that is not JSON or lacks the transaction", () => {
		expect(() => parseKofiPayload("not json")).toThrow(InvalidArgumentError);
		expect(() => parseKofiPayload(JSON.stringify({ type: "Donation", amount: "5" }))).toThrow(
			InvalidArgumentError,
		);
	});
});
