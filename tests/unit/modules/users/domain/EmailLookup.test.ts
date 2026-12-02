import { describe, expect, it } from "bun:test";

import { pickAccountByEmail } from "../../../../../src/modules/user/domain/EmailLookup";

const account = (id: string, email: string) => ({ id, email });

describe("pickAccountByEmail", () => {
	it("finds the only account whose stored address carries a stray space", () => {
		const stored = account("a", "duelist@example.com ");

		expect(pickAccountByEmail([stored], "duelist@example.com")).toBe(stored);
	});

	it("finds the only account whose stored address differs in letter case", () => {
		const stored = account("a", "Duelist@Example.com");

		expect(pickAccountByEmail([stored], "duelist@example.com")).toBe(stored);
	});

	it("prefers the account stored exactly as typed over a look-alike", () => {
		const lookAlike = account("a", "Duelist@example.com");
		const exact = account("b", "duelist@example.com");

		expect(pickAccountByEmail([lookAlike, exact], "duelist@example.com")).toBe(exact);
	});

	it("prefers the account stored as typed once the typed spaces are dropped", () => {
		const lookAlike = account("a", "Duelist@example.com");
		const exact = account("b", "duelist@example.com");

		expect(pickAccountByEmail([lookAlike, exact], " duelist@example.com ")).toBe(exact);
	});

	it("answers nobody when several look-alikes match and none is exact", () => {
		const candidates = [account("a", "Duelist@example.com"), account("b", "duelist@example.com ")];

		expect(pickAccountByEmail(candidates, "DUELIST@example.com")).toBeNull();
	});

	it("answers nobody when no account has the address", () => {
		expect(pickAccountByEmail([], "duelist@example.com")).toBeNull();
	});
});
