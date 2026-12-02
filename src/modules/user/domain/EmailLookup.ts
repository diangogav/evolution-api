/**
 * Picks the account a typed address refers to, among the accounts that have it
 * once surrounding spaces and letter case are ignored.
 *
 * Older registrations stored the address as typed, so two accounts can differ
 * only by case or by a stray space. An exact match wins; without one, a single
 * candidate is the answer and several are nobody, because guessing could hand a
 * reset link or a session to the wrong account.
 */
export function pickAccountByEmail<T extends { email: string }>(
	candidates: T[],
	typed: string,
): T | null {
	const trimmed = typed.trim();
	const exact =
		candidates.find((candidate) => candidate.email === typed) ??
		candidates.find((candidate) => candidate.email === trimmed);
	if (exact) return exact;

	return candidates.length === 1 ? candidates[0] : null;
}
