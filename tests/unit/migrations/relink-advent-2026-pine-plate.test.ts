import { describe, expect, it, mock } from "bun:test";
import type { QueryRunner } from "typeorm";

import { PLATE_AND_SNOW_BOTS } from "../../../src/migrations/1783800600000-add-advent-2026-boss-plate-and-snow";
import { RelinkAdvent2026PinePlate1783800700000 } from "../../../src/migrations/1783800700000-relink-advent-2026-pine-plate";

describe("RelinkAdvent2026PinePlate", () => {
	it("links the published pine plate to the week 1 bosses, found by asset_ref", async () => {
		const query = mock(async (_sql: string, _params?: unknown[]) => undefined);
		await new RelinkAdvent2026PinePlate1783800700000().up({ query } as unknown as QueryRunner);

		expect(query.mock.calls[0][0]).toContain('JOIN "cosmetics" c ON c."asset_ref" = $2');
		expect(query.mock.calls[0][1]).toEqual([PLATE_AND_SNOW_BOTS, "lanes/advent-pine/"]);
	});

	it("unlinks only the plate on revert", async () => {
		const query = mock(async (_sql: string, _params?: unknown[]) => undefined);
		await new RelinkAdvent2026PinePlate1783800700000().down({ query } as unknown as QueryRunner);

		expect(query.mock.calls[0][0]).toContain('DELETE FROM "bot_loadouts"');
		expect(query.mock.calls[0][1]).toEqual([PLATE_AND_SNOW_BOTS, "lanes/advent-pine/"]);
	});
});
