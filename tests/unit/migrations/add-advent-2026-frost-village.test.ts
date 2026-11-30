import { describe, expect, it, mock } from "bun:test";
import type { QueryRunner } from "typeorm";

import {
	AddAdvent2026FrostVillage1783800300000,
	FROST_VILLAGE_ASSET_REF,
	FROST_VILLAGE_BOTS,
	RETIRED_ASSET_REF,
} from "../../../src/migrations/1783800300000-add-advent-2026-frost-village";
import { SeedAdvent2026Calendar1783800200000 } from "../../../src/migrations/1783800200000-seed-advent-2026-calendar";

async function calendarBots(): Promise<string[]> {
	const query = mock(async (_sql: string, _params?: unknown[]) => undefined);
	await new SeedAdvent2026Calendar1783800200000().up({ query } as unknown as QueryRunner);
	const doors = JSON.parse(query.mock.calls[0][1]?.[7] as string) as { botName: string }[];
	return doors.map((door) => door.botName);
}

describe("AddAdvent2026FrostVillage", () => {
	it("dresses the seven week 1 bosses of the calendar in the published playmat", async () => {
		const bots = await calendarBots();
		expect(FROST_VILLAGE_BOTS).toEqual(bots.slice(0, 7));

		const query = mock(async (_sql: string, _params?: unknown[]) => undefined);
		await new AddAdvent2026FrostVillage1783800300000().up({ query } as unknown as QueryRunner);

		expect(query.mock.calls[0][0]).toContain('INSERT INTO "bot_loadouts"');
		expect(query.mock.calls[0][0]).toContain('JOIN "cosmetics" c ON c."asset_ref" = $2');
		expect(query.mock.calls[0][1]).toEqual([FROST_VILLAGE_BOTS, "playmats/frost-village-cenital/"]);
	});

	it("adds the playmat to door 24's prize once, found by its asset_ref", async () => {
		const query = mock(async (_sql: string, _params?: unknown[]) => undefined);
		await new AddAdvent2026FrostVillage1783800300000().up({ query } as unknown as QueryRunner);

		const [sql, params] = query.mock.calls[1];
		expect(sql).toContain('UPDATE "advent_calendar_catalog"');
		expect(sql).toContain("NOT EXISTS");
		expect(params).toEqual(["advent-2026", 24, FROST_VILLAGE_ASSET_REF]);
	});

	it("removes the first upload from the catalog only while nothing uses it", async () => {
		const query = mock(async (_sql: string, _params?: unknown[]) => undefined);
		await new AddAdvent2026FrostVillage1783800300000().up({ query } as unknown as QueryRunner);

		const [sql, params] = query.mock.calls[2];
		expect(sql).toContain('DELETE FROM "cosmetics"');
		for (const table of ["user_loadouts", "bot_loadouts", "entitlements"])
			expect(sql).toContain(`"${table}"`);
		expect(params).toEqual(["playmats/frost-village/"]);
		expect(RETIRED_ASSET_REF).not.toBe(FROST_VILLAGE_ASSET_REF);
	});

	it("takes the prize and the looks back on revert", async () => {
		const query = mock(async (_sql: string, _params?: unknown[]) => undefined);
		await new AddAdvent2026FrostVillage1783800300000().down({ query } as unknown as QueryRunner);

		expect(query.mock.calls[0][0]).toContain('- c."id"::text');
		expect(query.mock.calls[1][0]).toContain('DELETE FROM "bot_loadouts"');
		expect(query.mock.calls[1][1]).toEqual([FROST_VILLAGE_BOTS, FROST_VILLAGE_ASSET_REF]);
	});
});
