import { t } from "elysia";

export const DonorCodeSchema = t.Object({
	code: t.String({
		description: "The player's donor code, to paste in the Ko-fi message (EVO-XXXX)",
	}),
});

export const KofiWebhookBodySchema = t.Object({
	data: t.String({ description: "The JSON Ko-fi sends, as a form field" }),
});

export const KofiWebhookResultSchema = t.Object({
	status: t.Union([
		t.Literal("matched"),
		t.Literal("unmatched"),
		t.Literal("ignored"),
		t.Literal("duplicate"),
	]),
});
