import { describe, expect, it, mock } from "bun:test";
import type { QueryRunner } from "typeorm";

import { FROST_VILLAGE_BOTS } from "../../../src/migrations/1783800300000-add-advent-2026-frost-village";
import {
	AddAdvent2026SentinelAvatars1783800500000,
	FENN_ASSET_REF,
	SENTINEL_AVATARS,
} from "../../../src/migrations/1783800500000-add-advent-2026-sentinel-avatars";

describe("AddAdvent2026SentinelAvatars", () => {
	it("gives each week 1 boss one avatar, Fenn his own", () => {
		expect(SENTINEL_AVATARS.map((look) => look.botName)).toEqual([...FROST_VILLAGE_BOTS]);
		expect(SENTINEL_AVATARS.find((look) => look.botName === "AdvFenn")?.assetRef).toBe(
			FENN_ASSET_REF,
		);
		expect(SENTINEL_AVATARS.filter((look) => look.assetRef === FENN_ASSET_REF)).toHaveLength(1);
	});

	it("dresses the bosses by asset_ref and gives Fenn's avatar on door 1", async () => {
		const query = mock(async (_sql: string, _params?: unknown[]) => undefined);
		await new AddAdvent2026SentinelAvatars1783800500000().up({ query } as unknown as QueryRunner);

		expect(query.mock.calls[0][0]).toContain(
			'JOIN "cosmetics" c ON c."asset_ref" = look.asset_ref',
		);
		expect((query.mock.calls[0][1] as string[][])[1]).toContain("avatars/advent-sentinel-ember/");
		expect(query.mock.calls[1][0]).toContain("NOT EXISTS");
		expect(query.mock.calls[1][1]).toEqual(["advent-2026", 1, "avatars/advent-fenn/"]);
	});

	it("takes the prize and the looks back on revert", async () => {
		const query = mock(async (_sql: string, _params?: unknown[]) => undefined);
		await new AddAdvent2026SentinelAvatars1783800500000().down({ query } as unknown as QueryRunner);

		expect(query.mock.calls[0][1]).toEqual(["advent-2026", 1, FENN_ASSET_REF]);
		expect(query.mock.calls[1][0]).toContain('DELETE FROM "bot_loadouts"');
	});
});
