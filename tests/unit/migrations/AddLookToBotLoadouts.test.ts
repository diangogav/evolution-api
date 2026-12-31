import { describe, expect, it } from "bun:test";
import type { QueryRunner } from "typeorm";

import {
	AddLookToBotLoadouts1784000000000,
	HALLOWEEN_2026_BOTS,
} from "../../../src/migrations/1784000000000-add-look-to-bot-loadouts";

function recordingRunner(): { runner: QueryRunner; calls: { sql: string; params?: unknown[] }[] } {
	const calls: { sql: string; params?: unknown[] }[] = [];
	const runner = {
		query: async (sql: string, params?: unknown[]) => {
			calls.push({ sql, params });
			return [];
		},
	} as unknown as QueryRunner;
	return { runner, calls };
}

describe("AddLookToBotLoadouts", () => {
	it("adds the look, files the stored rows under their event and widens the key", async () => {
		const { runner, calls } = recordingRunner();

		await new AddLookToBotLoadouts1784000000000().up(runner);

		expect(calls.map((call) => call.sql.split('"').slice(0, 4).join('"'))).toEqual([
			'ALTER TABLE "bot_loadouts" ADD COLUMN "look',
			'UPDATE "bot_loadouts" SET "look',
			'UPDATE "bot_loadouts" SET "look',
			'ALTER TABLE "bot_loadouts" DROP CONSTRAINT "PK_bot_loadouts',
			'ALTER TABLE "bot_loadouts" ADD CONSTRAINT "PK_bot_loadouts',
		]);
		expect(calls[0].sql).toContain("NOT NULL DEFAULT 'default'");
		expect(calls[1].sql).toContain(`'advent-2026' WHERE "bot_name" LIKE 'Adv%'`);
		expect(calls[2].params).toEqual([[...HALLOWEEN_2026_BOTS]]);
		expect(calls[4].sql).toContain('PRIMARY KEY ("bot_name", "look", "cosmetic_type")');
	});

	it("names the eleven bots of the Halloween event", () => {
		expect(HALLOWEEN_2026_BOTS).toHaveLength(11);
		expect(HALLOWEEN_2026_BOTS).toContain("Lich");
	});

	it("goes back to one look per bot and the old key", async () => {
		const { runner, calls } = recordingRunner();

		await new AddLookToBotLoadouts1784000000000().down(runner);

		expect(calls).toHaveLength(5);
		expect(calls[3].sql).toBe('ALTER TABLE "bot_loadouts" DROP COLUMN "look"');
		expect(calls[4].sql).toContain('PRIMARY KEY ("bot_name", "cosmetic_type")');
	});
});
