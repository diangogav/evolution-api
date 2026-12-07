import { NotFoundError } from "../../../shared/errors/NotFoundError";
import {
	type AdventStatsRepository,
	buildAdventReport,
	type DuelTally,
} from "../domain/AdventReport";

export interface GetAdventStatsInput {
	calendarId?: string;
	now: Date;
}

export interface GetAdventStatsResult {
	calendar: {
		id: string;
		name: string;
		format: string;
		startsAt: string;
		endsAt: string;
		recoveryPrice: number;
		doorCount: number;
	};
	now: string;
	openDay: number;
	doors: {
		day: number;
		botName: string;
		prizeEssence: number;
		open: boolean;
		players: number;
		cleared: number;
		recovered: number;
		attempts: number;
		duels: DuelTally;
		returning: number;
	}[];
	players: {
		total: number;
		clearedAny: number;
		byDoorsCleared: { doors: number; players: number }[];
	};
	essence: { prizes: number; die: number; recoveries: number };
	leaders: {
		userId: string;
		username: string | null;
		cleared: number;
		attempts: number;
		recoveries: number;
		lastClearedAt: string | null;
	}[];
}

export class GetAdventStats {
	constructor(private readonly repository: AdventStatsRepository) {}

	async run(input: GetAdventStatsInput): Promise<GetAdventStatsResult> {
		const calendar =
			input.calendarId === undefined
				? await this.repository.findLatestCalendar()
				: await this.repository.findCalendar(input.calendarId);
		if (!calendar) {
			throw new NotFoundError(
				input.calendarId === undefined
					? "No advent calendar exists"
					: `Advent calendar ${input.calendarId} not found`,
			);
		}

		const report = buildAdventReport(
			calendar,
			await this.repository.readActivity(calendar.id),
			input.now,
		);

		return {
			calendar: {
				id: calendar.id,
				name: calendar.name,
				format: calendar.format,
				startsAt: calendar.startsAt.toISOString(),
				endsAt: calendar.endsAt.toISOString(),
				recoveryPrice: calendar.recoveryPrice,
				doorCount: calendar.doors.length,
			},
			now: input.now.toISOString(),
			openDay: report.openDay,
			doors: report.doors,
			players: report.players,
			essence: report.essence,
			leaders: report.leaders.map((leader) => ({
				...leader,
				lastClearedAt: leader.lastClearedAt?.toISOString() ?? null,
			})),
		};
	}
}
