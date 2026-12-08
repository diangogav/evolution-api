import { describe, expect, it } from "bun:test";

import { GetHourlyActivity } from "../../../../../src/modules/activity-stats/application/GetHourlyActivity";
import type { ActivityWindow } from "../../../../../src/modules/activity-stats/domain/ActivityPulse";
import type {
	HourlyActivityRepository,
	HourlyCounts,
} from "../../../../../src/modules/activity-stats/domain/HourlyActivity";
import { InvalidArgumentError } from "../../../../../src/shared/errors/InvalidArgumentError";

class FakeHourlyRepository implements HourlyActivityRepository {
	readonly calls: { range: ActivityWindow; timeZone: string }[] = [];

	async countHourly(range: ActivityWindow, timeZone: string): Promise<HourlyCounts> {
		this.calls.push({ range, timeZone });
		return {
			cells: [
				{ banListName: "Edison", hour: 21, weekday: 3, rankedMatches: 4, unrankedMatches: 0 },
			],
			players: [{ banListName: "Edison", hour: 21, players: 3 }],
		};
	}
}

const NOW = new Date("2026-12-04T18:00:00.000Z");

describe("GetHourlyActivity", () => {
	it("defaults to the last 30 days in Caracas time", async () => {
		const repository = new FakeHourlyRepository();

		const result = await new GetHourlyActivity(repository).run({ now: NOW });

		expect(repository.calls).toEqual([
			{
				range: { from: new Date("2026-11-04T18:00:00.000Z"), to: NOW },
				timeZone: "America/Caracas",
			},
		]);
		expect(result.from).toBe("2026-11-04T18:00:00.000Z");
		expect(result.to).toBe("2026-12-04T18:00:00.000Z");
		expect(result.timeZone).toBe("America/Caracas");
		expect(result.banLists[0]?.hours[21]).toEqual({
			hour: 21,
			rankedMatches: 4,
			unrankedMatches: 0,
			players: 3,
		});
	});

	it("passes the requested days and time zone", async () => {
		const repository = new FakeHourlyRepository();

		await new GetHourlyActivity(repository).run({ now: NOW, days: 7, timeZone: "UTC" });

		expect(repository.calls[0]?.timeZone).toBe("UTC");
		expect(repository.calls[0]?.range.from).toEqual(new Date("2026-11-27T18:00:00.000Z"));
	});

	it("rejects days out of range and unknown time zones without querying", async () => {
		const repository = new FakeHourlyRepository();
		const useCase = new GetHourlyActivity(repository);

		await expect(useCase.run({ now: NOW, days: 0 })).rejects.toThrow(InvalidArgumentError);
		await expect(useCase.run({ now: NOW, days: 91 })).rejects.toThrow(InvalidArgumentError);
		await expect(useCase.run({ now: NOW, timeZone: "Mars/Olympus" })).rejects.toThrow(
			InvalidArgumentError,
		);
		expect(repository.calls).toHaveLength(0);
	});
});
