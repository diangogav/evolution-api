import { describe, expect, it, mock } from "bun:test";
import type { QueryRunner } from "typeorm";

import {
	DOOR_22_OPEN_UNTIL,
	ExtendAdvent2026Door221783901000000,
} from "../../../src/migrations/1783901000000-extend-advent-2026-door-22";

describe("ExtendAdvent2026Door22", () => {
	it("sets openUntil on door 22 and removes it on revert", async () => {
		const query = mock(async (_sql: string, _params?: unknown[]) => undefined);
		const migration = new ExtendAdvent2026Door221783901000000();
		const runner = { query } as unknown as QueryRunner;

		await migration.up(runner);
		await migration.down(runner);

		expect(query.mock.calls[0][1]).toEqual(["advent-2026", 22, DOOR_22_OPEN_UNTIL]);
		expect(query.mock.calls[0][0]).toContain("'openUntil'");
		expect(query.mock.calls[1][1]).toEqual(["advent-2026", 22]);
		expect(query.mock.calls[1][0]).toContain("door - 'openUntil'");
	});

	it("keeps the door open until 25 December 00:00 UTC", () => {
		expect(DOOR_22_OPEN_UNTIL).toBe("2026-12-25T00:00:00Z");
	});
});
