import { describe, expect, it, mock } from "bun:test";
import type { QueryRunner } from "typeorm";

import {
	AddAdvent2026BossPlateAndSnow1783800600000,
	PLATE_AND_SNOW_BOTS,
} from "../../../src/migrations/1783800600000-add-advent-2026-boss-plate-and-snow";

describe("AddAdvent2026BossPlateAndSnow", () => {
	it("gives the week 1 bosses the pine plate and the snowfall, found by asset_ref", async () => {
		const query = mock(async (_sql: string, _params?: unknown[]) => undefined);
		await new AddAdvent2026BossPlateAndSnow1783800600000().up({ query } as unknown as QueryRunner);

		expect(PLATE_AND_SNOW_BOTS).toHaveLength(7);
		expect(query.mock.calls[0][0]).toContain('INSERT INTO "bot_loadouts"');
		expect(query.mock.calls[0][1]).toEqual([
			PLATE_AND_SNOW_BOTS,
			["lanes/advent-pine/", "ambience/snowfall/"],
		]);
	});

	it("takes both looks back on revert", async () => {
		const query = mock(async (_sql: string, _params?: unknown[]) => undefined);
		await new AddAdvent2026BossPlateAndSnow1783800600000().down({
			query,
		} as unknown as QueryRunner);

		expect(query.mock.calls[0][0]).toContain('DELETE FROM "bot_loadouts"');
		expect(query.mock.calls[0][1]).toEqual([
			PLATE_AND_SNOW_BOTS,
			["lanes/advent-pine/", "ambience/snowfall/"],
		]);
	});
});
