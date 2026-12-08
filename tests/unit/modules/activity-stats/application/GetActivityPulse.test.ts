import { describe, expect, it } from "bun:test";

import { GetActivityPulse } from "../../../../../src/modules/activity-stats/application/GetActivityPulse";
import type {
	ActivityPulseRepository,
	ActivityWindow,
	BanListCount,
	PulseCounts,
} from "../../../../../src/modules/activity-stats/domain/ActivityPulse";

const COUNTS: PulseCounts = {
	newUsers: 36,
	activePlayers: 72,
	rankedMatches: 81,
	unrankedMatches: 309,
	evoduelRankedMatches: 6,
	evoduelUnrankedMatches: 155,
	evoduelUnrankedVsBots: 117,
};

class FakePulseRepository implements ActivityPulseRepository {
	readonly windows: ActivityWindow[] = [];
	readonly banListWindows: ActivityWindow[] = [];

	async countWindow(window: ActivityWindow): Promise<PulseCounts> {
		this.windows.push(window);
		return window.from.getUTCDate() === 4 ? COUNTS : { ...COUNTS, newUsers: 37 };
	}

	async countBanLists(window: ActivityWindow): Promise<BanListCount[]> {
		this.banListWindows.push(window);
		return [
			{ banListName: "2010.03 Edison", rankedMatches: 7, unrankedMatches: 0 },
			{ banListName: "2026.10 TCG", rankedMatches: 67, unrankedMatches: 40 },
		];
	}
}

describe("GetActivityPulse", () => {
	it("answers today so far, yesterday up to the same time and today's ban lists busiest first", async () => {
		const repository = new FakePulseRepository();
		const now = new Date("2026-12-04T18:41:00.000Z");

		const result = await new GetActivityPulse(repository).run({ now, period: "day" });

		expect(result.now).toBe("2026-12-04T18:41:00.000Z");
		expect(result.period).toBe("day");
		expect(result.current).toEqual({
			start: "2026-12-04T00:00:00.000Z",
			end: "2026-12-04T18:41:00.000Z",
			...COUNTS,
		});
		expect(result.previous).toEqual({
			start: "2026-12-03T00:00:00.000Z",
			end: "2026-12-03T18:41:00.000Z",
			...COUNTS,
			newUsers: 37,
		});
		expect(result.byBanList.map((entry) => entry.banListName)).toEqual([
			"2026.10 TCG",
			"2010.03 Edison",
		]);
		expect(repository.windows[1]).toEqual({
			from: new Date("2026-12-03T00:00:00.000Z"),
			to: new Date("2026-12-03T18:41:00.000Z"),
		});
		expect(repository.banListWindows).toEqual([
			{ from: new Date("2026-12-04T00:00:00.000Z"), to: now },
		]);
	});

	it("counts the month so far and last month up to the same point, ban lists for this month", async () => {
		const repository = new FakePulseRepository();
		const now = new Date("2026-12-04T18:41:00.000Z");

		const result = await new GetActivityPulse(repository).run({ now, period: "month" });

		expect(result.period).toBe("month");
		expect(repository.windows).toEqual([
			{ from: new Date("2026-12-01T00:00:00.000Z"), to: now },
			{ from: new Date("2026-11-01T00:00:00.000Z"), to: new Date("2026-11-04T18:41:00.000Z") },
		]);
		expect(repository.banListWindows).toEqual([
			{ from: new Date("2026-12-01T00:00:00.000Z"), to: now },
		]);
	});
});
