import { t } from "elysia";

export const DonorCodeSchema = t.Object({
	code: t.String({
		description: "The player's donor code, to paste in the Ko-fi message (EVO-XXXX)",
	}),
	donor: t.Union(
		[
			t.Object({
				until: t.Union([t.String({ format: "date-time" }), t.Null()], {
					description: "When the donor benefits end; null when they do not end",
				}),
			}),
			t.Null(),
		],
		{ description: "The player's active donor benefits, or null when there are none" },
	),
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
