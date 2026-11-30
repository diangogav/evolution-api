import { describe, expect, it, mock } from "bun:test";
import type { QueryRunner } from "typeorm";

import {
	AddAdvent2026FrostSeal1783800400000,
	FROST_SEAL_ASSET_REF,
	FROST_SEAL_BOTS,
} from "../../../src/migrations/1783800400000-add-advent-2026-frost-seal";

describe("AddAdvent2026FrostSeal", () => {
	it("dresses the week 1 bosses in the sleeve and gives it on door 6, found by asset_ref", async () => {
		const query = mock(async (_sql: string, _params?: unknown[]) => undefined);
		await new AddAdvent2026FrostSeal1783800400000().up({ query } as unknown as QueryRunner);

		expect(FROST_SEAL_BOTS).toHaveLength(7);
		expect(query.mock.calls[0][0]).toContain('INSERT INTO "bot_loadouts"');
		expect(query.mock.calls[0][1]).toEqual([FROST_SEAL_BOTS, "sleeves/advent-frost-seal/"]);
		expect(query.mock.calls[1][0]).toContain("NOT EXISTS");
		expect(query.mock.calls[1][1]).toEqual(["advent-2026", 6, FROST_SEAL_ASSET_REF]);
	});

	it("takes the prize and the looks back on revert", async () => {
		const query = mock(async (_sql: string, _params?: unknown[]) => undefined);
		await new AddAdvent2026FrostSeal1783800400000().down({ query } as unknown as QueryRunner);

		expect(query.mock.calls[0][1]).toEqual(["advent-2026", 6, FROST_SEAL_ASSET_REF]);
		expect(query.mock.calls[1][0]).toContain('DELETE FROM "bot_loadouts"');
	});
});
