import { InvalidArgumentError } from "../../../shared/errors/InvalidArgumentError";
import {
	type BanListHours,
	buildHourlyReport,
	DEFAULT_TIME_ZONE,
	HOURLY_DAYS,
	type HourlyActivityRepository,
	hourlyRange,
	isValidTimeZone,
} from "../domain/HourlyActivity";

export interface GetHourlyActivityInput {
	days?: number;
	timeZone?: string;
	now: Date;
}

export interface GetHourlyActivityResult {
	from: string;
	to: string;
	timeZone: string;
	banLists: BanListHours[];
}

export class GetHourlyActivity {
	constructor(private readonly repository: HourlyActivityRepository) {}

	async run(input: GetHourlyActivityInput): Promise<GetHourlyActivityResult> {
		const days = input.days ?? HOURLY_DAYS.default;
		if (!Number.isInteger(days) || days < 1 || days > HOURLY_DAYS.max) {
			throw new InvalidArgumentError(`days must be an integer between 1 and ${HOURLY_DAYS.max}`);
		}
		const timeZone = input.timeZone ?? DEFAULT_TIME_ZONE;
		if (!isValidTimeZone(timeZone)) {
			throw new InvalidArgumentError(`Unknown time zone: ${timeZone}`);
		}

		const range = hourlyRange(input.now, days);
		const counts = await this.repository.countHourly(range, timeZone);

		return {
			from: range.from.toISOString(),
			to: range.to.toISOString(),
			timeZone,
			banLists: buildHourlyReport(counts.cells, counts.players),
		};
	}
}
