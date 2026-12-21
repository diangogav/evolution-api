import { afterAll, beforeEach, describe, expect, it, spyOn } from "bun:test";
import { Elysia } from "elysia";

import { cosmeticsDataSource } from "../../../../src/cosmetics-data-source";
import { publicDonorsRouter } from "../../../../src/server/routes/public-donors-router";

const app = new Elysia().use(publicDonorsRouter);
const query = spyOn(cosmeticsDataSource, "query");

beforeEach(() => {
	query.mockReset();
	query.mockResolvedValue([{ userId: "u1", username: "Yugi" }]);
});
afterAll(() => query.mockRestore());

const get = () => app.handle(new Request("http://localhost/donors"));

describe("GET /donors", () => {
	it("answers who the active donors are without a token", async () => {
		const response = await get();

		expect(response.status).toBe(200);
		expect(await response.json()).toEqual({ donors: [{ userId: "u1", username: "Yugi" }] });
	});

	it("asks only for DONOR tiers that are active now, on accounts that still exist", async () => {
		const before = Date.now();
		await get();

		const [sql, params] = query.mock.calls[0] as [string, [string, string, Date]];
		expect(params.slice(0, 2)).toEqual(["TIER", "DONOR"]);
		expect(params[2].getTime()).toBeGreaterThanOrEqual(before);
		expect(sql).toContain("e.expires_at IS NULL OR e.expires_at > $3");
		expect(sql).toContain("u.deleted_at IS NULL");
	});

	it("sets a short public cache", async () => {
		expect((await get()).headers.get("Cache-Control")).toBe("public, max-age=60");
	});
});
