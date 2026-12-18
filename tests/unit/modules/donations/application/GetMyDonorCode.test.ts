import { describe, expect, it } from "bun:test";

import { GetMyDonorCode } from "../../../../../src/modules/donations/application/GetMyDonorCode";
import { FakeCodes } from "./fakes";

describe("GetMyDonorCode", () => {
	it("makes a code on first read and returns the same one afterwards", async () => {
		const codes = new FakeCodes();
		const get = new GetMyDonorCode(codes);

		const first = await get.run("user-1");
		expect(first.code).toMatch(/^EVO-[A-HJ-NP-Z2-9]{4}$/);
		expect(await get.run("user-1")).toEqual(first);
	});

	it("tries again when the new code belongs to someone else", async () => {
		const codes = new FakeCodes();
		codes.byUser.set("user-2", "EVO-AAAA");
		const sequence = [0, 0, 0, 0, 0.5, 0.5, 0.5, 0.5];
		let i = 0;
		const get = new GetMyDonorCode(codes, () => sequence[i++ % sequence.length]!);

		expect((await get.run("user-1")).code).not.toBe("EVO-AAAA");
	});
});
