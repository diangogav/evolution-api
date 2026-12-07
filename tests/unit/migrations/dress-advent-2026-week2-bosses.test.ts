import { describe, expect, it, mock } from "bun:test";
import type { QueryRunner } from "typeorm";

import {
	DressAdvent2026Week2Bosses1783801100000,
	FROST_VILLAGE_SET,
	WEEK2_BOSS_AVATARS,
	WEEK2_LOOK_PARAMS,
} from "../../../src/migrations/1783801100000-dress-advent-2026-week2-bosses";

describe("DressAdvent2026Week2Bosses", () => {
	it("dresses the bosses of doors 8 to 14", () => {
		expect(WEEK2_BOSS_AVATARS.map((look) => look.botName)).toEqual([
			"AdvGemelas",
			"AdvCarbon",
			"AdvVentisca",
			"AdvOropel",
			"AdvVillancico",
			"AdvAurora",
			"AdvNox",
		]);
	});

	it("gives every boss its avatar and the whole frost village set", () => {
		const [bots, refs] = WEEK2_LOOK_PARAMS;

		expect(bots).toHaveLength(WEEK2_BOSS_AVATARS.length * (FROST_VILLAGE_SET.length + 1));
		const gemelas = refs.filter((_, index) => bots[index] === "AdvGemelas");
		expect(gemelas).toEqual(["avatars/advent-sentinel-wood/", ...FROST_VILLAGE_SET]);
	});

	it("upserts the looks by asset_ref and deletes the same looks on revert", async () => {
		const query = mock(async (_sql: string, _params?: unknown[]) => undefined);
		const migration = new DressAdvent2026Week2Bosses1783801100000();
		const runner = { query } as unknown as QueryRunner;

		await migration.up(runner);
		await migration.down(runner);

		expect(query.mock.calls[0][0]).toContain("ON CONFLICT");
		expect(query.mock.calls[1][0]).toContain('DELETE FROM "bot_loadouts"');
		expect(query.mock.calls[1][1]).toEqual(query.mock.calls[0][1]);
	});
});
