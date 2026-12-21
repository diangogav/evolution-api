import { t } from "elysia";

export const ActiveDonorsSchema = t.Object({
	donors: t.Array(t.Object({ userId: t.String(), username: t.String() })),
});
