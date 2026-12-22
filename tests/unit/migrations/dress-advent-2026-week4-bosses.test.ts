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
		expect(WEEK4_BOSS_AVATARS.map(({ day, botName }) => [day, botName])).toEqual([
			[22, "AdvEspectro"],
			[23, "AdvGuardia"],
			[24, "AdvPrimero"],
		]);
	});

	it("gives every boss its own avatar and the whole frost village set", () => {
		const [bots, refs] = WEEK4_LOOK_PARAMS;

		expect(bots).toHaveLength(WEEK4_BOSS_AVATARS.length * (FROST_VILLAGE_SET.length + 1));
		const guardia = refs.filter((_, index) => bots[index] === "AdvGuardia");
		expect(guardia).toEqual(["avatars/advent-guardia/", ...FROST_VILLAGE_SET]);
	});

	it("adds each avatar to its door prize and removes it on revert", async () => {
		const query = mock(async (_sql: string, _params?: unknown[]) => undefined);
		const migration = new DressAdvent2026Week4Bosses1783901100000();
		const runner = { query } as unknown as QueryRunner;

		await migration.up(runner);
		const prizes = query.mock.calls.slice(1, 4);
		expect(prizes.map(([sql]) => sql.includes("NOT EXISTS"))).toEqual([true, true, true]);
		expect(prizes.map(([, params]) => params)).toEqual([
			["advent-2026", 22, "avatars/advent-espectro/"],
			["advent-2026", 23, "avatars/advent-guardia/"],
			["advent-2026", 24, "avatars/advent-primero/"],
		]);

		await migration.down(runner);
		const reverted = query.mock.calls.slice(4);
		expect(reverted.slice(0, 3).map(([, params]) => params)).toEqual(
			prizes.map(([, params]) => params),
		);
		expect(reverted[3][0]).toContain('DELETE FROM "bot_loadouts"');
		expect(reverted[3][1]).toEqual(query.mock.calls[0][1]);
	});

	it("upserts the looks by asset_ref", async () => {
		const query = mock(async (_sql: string, _params?: unknown[]) => undefined);
		await new DressAdvent2026Week4Bosses1783901100000().up({ query } as unknown as QueryRunner);

		expect(query.mock.calls[0][0]).toContain("ON CONFLICT");
	});
});
