import { InvalidArgumentError } from "../../../shared/errors/InvalidArgumentError";
import { ECONOMY_DAYS, economyRange } from "../domain/EconomyRange";
import {
	buildEconomyReport,
	type EconomyStatsRepository,
	economyQuery,
} from "../domain/EconomyReport";

export interface GetEconomyStatsInput {
	days?: number;
	now: Date;
}

export interface GetEconomyStatsResult {
	from: string;
	to: string;
	range: { earned: number; spent: number; earners: number; spenders: number };
	byKind: { kind: string; earned: number; spent: number; users: number }[];
	byDay: { date: string; earned: number; spent: number }[];
	balances: {
		total: number;
		holders: { atLeast: number; users: number }[];
		holders500ActiveLast7Days: number;
		holders500OnEvoduelLast30Days: number;
	};
	store: {
		cosmeticId: string;
		name: string;
		type: string;
		price: number;
		active: boolean;
		sales: number;
		salesAllTime: number;
		lastSoldAt: string | null;
	}[];
	buyers: {
		userId: string;
		username: string | null;
		purchases: number;
		spent: number;
		balance: number;
		lastAt: string;
	}[];
}

export class GetEconomyStats {
	constructor(private readonly repository: EconomyStatsRepository) {}

	async run(input: GetEconomyStatsInput): Promise<GetEconomyStatsResult> {
		const days = input.days ?? ECONOMY_DAYS.default;
		if (!Number.isInteger(days) || days < 1 || days > ECONOMY_DAYS.max) {
			throw new InvalidArgumentError(`days must be an integer between 1 and ${ECONOMY_DAYS.max}`);
		}

		const range = economyRange(days, input.now);
		const report = buildEconomyReport(range, await this.repository.read(economyQuery(range)));

		return {
			from: range.from.toISOString(),
			to: range.to.toISOString(),
			range: report.range,
			byKind: report.byKind,
			byDay: report.byDay,
			balances: {
				total: report.balances.total,
				holders: report.balances.holders.map((holder) => ({ ...holder })),
				holders500ActiveLast7Days: report.balances.activeLast7Days,
				holders500OnEvoduelLast30Days: report.balances.onEvoduelLast30Days,
			},
			store: report.store.map((item) => ({
				...item,
				lastSoldAt: item.lastSoldAt?.toISOString() ?? null,
			})),
			buyers: report.buyers.map((buyer) => ({ ...buyer, lastAt: buyer.lastAt.toISOString() })),
		};
	}
}
