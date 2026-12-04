import {
	type ActivityPulseRepository,
	type PulseCounts,
	pulseWindows,
	sortBanListCounts,
} from "../domain/ActivityPulse";

export interface GetActivityPulseInput {
	now: Date;
}

type PulseDay = { start: string } & PulseCounts;

export interface GetActivityPulseResult {
	now: string;
	today: PulseDay;
	yesterday: PulseDay;
	byBanListToday: { banListName: string; rankedMatches: number; unrankedMatches: number }[];
}

export class GetActivityPulse {
	constructor(private readonly repository: ActivityPulseRepository) {}

	async run(input: GetActivityPulseInput): Promise<GetActivityPulseResult> {
		const { today, yesterday } = pulseWindows(input.now);
		const [todayCounts, yesterdayCounts, banLists] = await Promise.all([
			this.repository.countWindow(today),
			this.repository.countWindow(yesterday),
			this.repository.countBanLists(today),
		]);

		return {
			now: input.now.toISOString(),
			today: { start: today.from.toISOString(), ...todayCounts },
			yesterday: { start: yesterday.from.toISOString(), ...yesterdayCounts },
			byBanListToday: sortBanListCounts(banLists).map((entry) => ({ ...entry })),
		};
	}
}
