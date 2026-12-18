// A player's donor code: `EVO-` and four characters a person can copy by eye, without the
// look-alikes 0/O and 1/I. Players paste it in their Ko-fi message, in any case.
export const DONOR_CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
const DONOR_CODE_LENGTH = 4;
const DONOR_CODE_IN_TEXT = /EVO-([A-HJ-NP-Z2-9]{4})(?![A-Z0-9])/i;

/** A new random code; `random` returns numbers in [0, 1). */
export function newDonorCode(random: () => number = Math.random): string {
	let body = "";
	for (let i = 0; i < DONOR_CODE_LENGTH; i++) {
		body += DONOR_CODE_ALPHABET[Math.floor(random() * DONOR_CODE_ALPHABET.length)];
	}
	return `EVO-${body}`;
}

/** The first donor code written anywhere in a text, upper case, or null. */
export function findDonorCode(text: string | null | undefined): string | null {
	const match = DONOR_CODE_IN_TEXT.exec(text ?? "");
	return match ? `EVO-${match[1]!.toUpperCase()}` : null;
}
