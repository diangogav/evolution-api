import { describe, expect, it, mock } from "bun:test";
import type { QueryRunner } from "typeorm";

import {
	DOOR_14_OPEN_UNTIL,
	ExtendAdvent2026Door141783801300000,
} from "../../../src/migrations/1783801300000-extend-advent-2026-door-14";

describe("ExtendAdvent2026Door14", () => {
	it("sets openUntil on door 14 and removes it on revert", async () => {
		const query = mock(async (_sql: string, _params?: unknown[]) => undefined);
		const migration = new ExtendAdvent2026Door141783801300000();
		const runner = { query } as unknown as QueryRunner;

		await migration.up(runner);
		await migration.down(runner);

		expect(query.mock.calls[0][1]).toEqual(["advent-2026", 14, DOOR_14_OPEN_UNTIL]);
		expect(query.mock.calls[0][0]).toContain("'openUntil'");
		expect(query.mock.calls[1][1]).toEqual(["advent-2026", 14]);
		expect(query.mock.calls[1][0]).toContain("door - 'openUntil'");
	});

	it("keeps the door open until 17 December 00:00 UTC", () => {
		expect(DOOR_14_OPEN_UNTIL).toBe("2026-12-17T00:00:00Z");
	});
});
