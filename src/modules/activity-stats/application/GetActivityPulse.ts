import {
	type ActivityPulseRepository,
	type ActivityWindow,
	type PulseCounts,
	type PulsePeriod,
	pulseWindows,
	sortBanListCounts,
} from "../domain/ActivityPulse";

export interface GetActivityPulseInput {
	now: Date;
	period: PulsePeriod;
}

type PulseWindowCounts = { start: string; end: string } & PulseCounts;

export interface GetActivityPulseResult {
	now: string;
	period: PulsePeriod;
	current: PulseWindowCounts;
	previous: PulseWindowCounts;
	byBanList: { banListName: string; rankedMatches: number; unrankedMatches: number }[];
}

export class GetActivityPulse {
	constructor(private readonly repository: ActivityPulseRepository) {}

	async run(input: GetActivityPulseInput): Promise<GetActivityPulseResult> {
		const { current, previous } = pulseWindows(input.now, input.period);
		const [currentCounts, previousCounts, banLists] = await Promise.all([
			this.repository.countWindow(current),
			this.repository.countWindow(previous),
			this.repository.countBanLists(current),
		]);

		return {
			now: input.now.toISOString(),
			period: input.period,
			current: { ...bounds(current), ...currentCounts },
			previous: { ...bounds(previous), ...previousCounts },
			byBanList: sortBanListCounts(banLists).map((entry) => ({ ...entry })),
		};
	}
}

function bounds(window: ActivityWindow): { start: string; end: string } {
	return { start: window.from.toISOString(), end: window.to.toISOString() };
}
