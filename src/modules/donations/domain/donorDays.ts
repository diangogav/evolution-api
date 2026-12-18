// What a donation is worth in DONOR days: 30 per coffee of 5 USD, rounded down, never
// less than 30. The Ko-fi page sells in USD; any other currency is left for a person.
export const COFFEE_USD = 5;
export const DAYS_PER_COFFEE = 30;

export function donorDaysFor(amount: number, currency: string): number | null {
	if (currency.trim().toUpperCase() !== "USD" || !Number.isFinite(amount) || amount <= 0) {
		return null;
	}
	return Math.max(1, Math.floor(amount / COFFEE_USD)) * DAYS_PER_COFFEE;
}
