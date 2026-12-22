import { describe, expect, it, mock } from "bun:test";
import type { QueryRunner } from "typeorm";

import {
	DressAdvent2026Week4Bosses1783901100000,
	WEEK4_BOSS_AVATARS,
	WEEK4_LOOK_PARAMS,
} from "../../../src/migrations/1783901100000-dress-advent-2026-week4-bosses";
import { FROST_VILLAGE_SET } from "../../../src/migrations/1783801100000-dress-advent-2026-week2-bosses";

describe("DressAdvent2026Week4Bosses", () => {
	it("dresses the bosses of doors 22 to 24", () => {
		expect(WEEK4_BOSS_AVATARS.map((look) => look.botName)).toEqual([
			"AdvEspectro",
			"AdvGuardia",
			"AdvPrimero",
		]);
	});

	it("gives every boss its avatar and the whole frost village set", () => {
		const [bots, refs] = WEEK4_LOOK_PARAMS;

		expect(bots).toHaveLength(WEEK4_BOSS_AVATARS.length * (FROST_VILLAGE_SET.length + 1));
		const guardia = refs.filter((_, index) => bots[index] === "AdvGuardia");
		expect(guardia).toEqual(["avatars/advent-sentinel-frost/", ...FROST_VILLAGE_SET]);
	});

	it("upserts the looks by asset_ref and deletes the same looks on revert", async () => {
		const query = mock(async (_sql: string, _params?: unknown[]) => undefined);
		const migration = new DressAdvent2026Week4Bosses1783901100000();
		const runner = { query } as unknown as QueryRunner;

		await migration.up(runner);
		await migration.down(runner);

		expect(query.mock.calls[0][0]).toContain("ON CONFLICT");
		expect(query.mock.calls[1][0]).toContain('DELETE FROM "bot_loadouts"');
		expect(query.mock.calls[1][1]).toEqual(query.mock.calls[0][1]);
	});
});
