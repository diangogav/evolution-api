import { describe, expect, it, mock } from "bun:test";
import type { QueryRunner } from "typeorm";

import {
	DressAdvent2026Week3Bosses1783801200000,
	WEEK3_BOSS_AVATARS,
	WEEK3_LOOK_PARAMS,
} from "../../../src/migrations/1783801200000-dress-advent-2026-week3-bosses";
import { FROST_VILLAGE_SET } from "../../../src/migrations/1783801100000-dress-advent-2026-week2-bosses";

describe("DressAdvent2026Week3Bosses", () => {
	it("dresses the bosses of doors 15 to 21", () => {
		expect(WEEK3_BOSS_AVATARS.map((look) => look.botName)).toEqual([
			"AdvSabueso",
			"AdvBardo",
			"AdvVelera",
			"AdvReno",
			"AdvRelojeria",
			"AdvSierpe",
			"AdvSolsticio",
		]);
	});

	it("gives every boss its avatar and the whole frost village set", () => {
		const [bots, refs] = WEEK3_LOOK_PARAMS;

		expect(bots).toHaveLength(WEEK3_BOSS_AVATARS.length * (FROST_VILLAGE_SET.length + 1));
		const sabueso = refs.filter((_, index) => bots[index] === "AdvSabueso");
		expect(sabueso).toEqual(["avatars/advent-sentinel-wood/", ...FROST_VILLAGE_SET]);
	});

	it("upserts the looks by asset_ref and deletes the same looks on revert", async () => {
		const query = mock(async (_sql: string, _params?: unknown[]) => undefined);
		const migration = new DressAdvent2026Week3Bosses1783801200000();
		const runner = { query } as unknown as QueryRunner;

		await migration.up(runner);
		await migration.down(runner);

		expect(query.mock.calls[0][0]).toContain("ON CONFLICT");
		expect(query.mock.calls[1][0]).toContain('DELETE FROM "bot_loadouts"');
		expect(query.mock.calls[1][1]).toEqual(query.mock.calls[0][1]);
	});
});
