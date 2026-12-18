import { describe, expect, it } from "bun:test";
import { Elysia } from "elysia";

import { donationsRouter } from "../../../../src/server/routes/donations-router";
import { mapDomainErrorStatus } from "../../../../src/server/server";

describe("donationsRouter", () => {
	const app = new Elysia().onError(mapDomainErrorStatus).use(donationsRouter);

	it("lets Ko-fi reach the webhook without a session, and is off without the token", async () => {
		const response = await app.handle(
			new Request("http://localhost/webhooks/kofi", {
				method: "POST",
				headers: { "content-type": "application/x-www-form-urlencoded" },
				body: new URLSearchParams({
					data: JSON.stringify({ kofi_transaction_id: "tx" }),
				}).toString(),
			}),
		);
		expect(response.status).toBe(503);
	});

	it("asks for a session to read a donor code", async () => {
		const response = await app.handle(new Request("http://localhost/me/donor-code"));
		expect(response.status).toBe(401);
	});
});
