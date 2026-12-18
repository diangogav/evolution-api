import { InvalidArgumentError } from "../../../shared/errors/InvalidArgumentError";

// The part of a Ko-fi webhook call this API reads. Ko-fi posts a form whose `data` field
// holds this JSON; `verification_token` is its only proof of origin.
export type KofiPayload = {
	readonly verificationToken: string;
	readonly transactionId: string;
	readonly type: string;
	readonly amount: number;
	readonly currency: string;
	readonly fromName: string | null;
	readonly email: string | null;
	readonly message: string | null;
};

/** Types that pay for the DONOR tier; shop orders and commissions are only recorded. */
export const DONATION_TYPES = ["Donation", "Subscription"] as const;

const text = (value: unknown): string | null =>
	typeof value === "string" && value.trim() !== "" ? value : null;

export function parseKofiPayload(data: string): KofiPayload {
	let raw: unknown;
	try {
		raw = JSON.parse(data);
	} catch {
		throw new InvalidArgumentError("Ko-fi data is not JSON");
	}
	if (typeof raw !== "object" || raw === null)
		throw new InvalidArgumentError("Ko-fi data is not an object");
	const fields = raw as Record<string, unknown>;
	const transactionId = text(fields.kofi_transaction_id);
	const type = text(fields.type);
	const amount = Number(fields.amount);
	if (!transactionId || !type || !Number.isFinite(amount)) {
		throw new InvalidArgumentError("Ko-fi data lacks the transaction, type or amount");
	}
	return {
		verificationToken: text(fields.verification_token) ?? "",
		transactionId,
		type,
		amount,
		currency: text(fields.currency) ?? "",
		fromName: text(fields.from_name),
		email: text(fields.email),
		message: text(fields.message),
	};
}
