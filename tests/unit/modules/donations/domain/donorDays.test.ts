import { describe, expect, it } from "bun:test";

import { donorDaysFor } from "../../../../../src/modules/donations/domain/donorDays";

describe("donorDaysFor", () => {
	it("gives 30 days per 5 USD, rounded down, never less than 30", () => {
		expect(donorDaysFor(5, "USD")).toBe(30);
		expect(donorDaysFor(12, "usd")).toBe(60);
		expect(donorDaysFor(15, "USD")).toBe(90);
		expect(donorDaysFor(3, "USD")).toBe(30);
	});

	it("leaves other currencies and empty amounts to a person", () => {
		expect(donorDaysFor(5, "EUR")).toBeNull();
		expect(donorDaysFor(0, "USD")).toBeNull();
		expect(donorDaysFor(Number.NaN, "USD")).toBeNull();
	});
});
