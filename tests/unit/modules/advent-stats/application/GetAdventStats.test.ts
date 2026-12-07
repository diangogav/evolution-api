import { describe, expect, it } from "bun:test";

import { GetAdventStats } from "../../../../../src/modules/advent-stats/application/GetAdventStats";
import type {
	AdventActivity,
	AdventStatsRepository,
	CalendarSummary,
} from "../../../../../src/modules/advent-stats/domain/AdventReport";
import { NotFoundError } from "../../../../../src/shared/errors/NotFoundError";

const NOW = new Date("2026-12-07T12:00:00.000Z");

const CALENDAR: CalendarSummary = {
	id: "advent-2026",
	name: "Aldea de Adviento",
	format: "goat",
	startsAt: new Date("2026-12-01T00:00:00.000Z"),
	endsAt: new Date("2026-12-31T00:00:00.000Z"),
	recoveryPrice: 60,
	doors: [{ day: 1, botName: "AdvFenn", prizeEssence: 40 }],
};

const ACTIVITY: AdventActivity = {
	doors: [{ day: 1, players: 1, cleared: 1, recovered: 0, attempts: 2, returning: 0 }],
	duels: [{ day: 1, outcome: "win", duels: 1 }],
	players: [
		{
			userId: "u1",
			username: "Chazz_666",
			cleared: 1,
			attempts: 2,
			recoveries: 0,
			lastClearedAt: new Date("2026-12-01T10:00:00.000Z"),
		},
	],
	essence: [{ segment: "door", total: 40 }],
};

function fakeRepository(calendar: CalendarSummary | null) {
	const calls: string[] = [];
	const repository: AdventStatsRepository = {
		findCalendar: async (id) => {
			calls.push(`find:${id}`);
			return calendar && calendar.id === id ? calendar : null;
		},
		findLatestCalendar: async () => {
			calls.push("latest");
			return calendar;
		},
		readActivity: async (id) => {
			calls.push(`activity:${id}`);
			return ACTIVITY;
		},
	};
	return { repository, calls };
}

describe("GetAdventStats", () => {
	it("reports the latest calendar when no id is given", async () => {
		const { repository, calls } = fakeRepository(CALENDAR);

		const result = await new GetAdventStats(repository).run({ now: NOW });

		expect(calls).toEqual(["latest", "activity:advent-2026"]);
		expect(result.calendar).toEqual({
			id: "advent-2026",
			name: "Aldea de Adviento",
			format: "goat",
			startsAt: "2026-12-01T00:00:00.000Z",
			endsAt: "2026-12-31T00:00:00.000Z",
			recoveryPrice: 60,
			doorCount: 1,
		});
		expect(result.now).toBe("2026-12-07T12:00:00.000Z");
		expect(result.openDay).toBe(1);
		expect(result.doors[0]?.duels).toEqual({ win: 1, loss: 0, void: 0, playerVoid: 0 });
		expect(result.essence).toEqual({ prizes: 40, die: 0, recoveries: 0 });
		expect(result.leaders).toEqual([
			{
				userId: "u1",
				username: "Chazz_666",
				cleared: 1,
				attempts: 2,
				recoveries: 0,
				lastClearedAt: "2026-12-01T10:00:00.000Z",
			},
		]);
	});

	it("reads the requested calendar", async () => {
		const { repository, calls } = fakeRepository(CALENDAR);

		await new GetAdventStats(repository).run({ calendarId: "advent-2026", now: NOW });

		expect(calls).toEqual(["find:advent-2026", "activity:advent-2026"]);
	});

	it("answers not found for an unknown calendar or when none exists", async () => {
		const useCase = new GetAdventStats(fakeRepository(CALENDAR).repository);
		await expect(useCase.run({ calendarId: "nope", now: NOW })).rejects.toThrow(NotFoundError);

		const empty = new GetAdventStats(fakeRepository(null).repository);
		await expect(empty.run({ now: NOW })).rejects.toThrow(NotFoundError);
	});
});
