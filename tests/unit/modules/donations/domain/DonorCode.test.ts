import { describe, expect, it } from "bun:test";

import {
	DONOR_CODE_ALPHABET,
	findDonorCode,
	newDonorCode,
} from "../../../../../src/modules/donations/domain/DonorCode";

describe("DonorCode", () => {
	it("makes EVO- codes without look-alike characters", () => {
		let i = 0;
		const code = newDonorCode(() => (i++ % 8) / 8);
		expect(code).toMatch(/^EVO-[A-HJ-NP-Z2-9]{4}$/);
		expect(DONOR_CODE_ALPHABET).not.toMatch(/[01IO]/);
	});

	it("finds a code anywhere in a message, in any case", () => {
		expect(findDonorCode("gracias! mi código es evo-7k2m :)")).toBe("EVO-7K2M");
		expect(findDonorCode("EVO-AB2C")).toBe("EVO-AB2C");
	});

	it("finds nothing in a message without a valid code", () => {
		expect(findDonorCode("thanks for the game")).toBeNull();
		expect(findDonorCode("EVO-AB0C")).toBeNull();
		expect(findDonorCode("EVO-ABCDE")).toBeNull();
		expect(findDonorCode(null)).toBeNull();
	});
});
