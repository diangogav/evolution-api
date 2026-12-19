import { Mission } from "../domain/Mission";
import { MissionCatalogRepository } from "../domain/MissionCatalogRepository";
import { TransactionRunner } from "../domain/TransactionRunner";
import { UnpaidCompletionSource } from "../domain/UnpaidCompletionSource";
import { currentMissions } from "../domain/currentMissions";
import { MissionPayout } from "./MissionPayout";

export type CreditCompletedMissionsInput = { now: Date; dryRun: boolean };
export type CreditCompletedMissionsResult = {
	/** Completed essence missions of today and this week with no payout yet. */
	unpaid: number;
	players: number;
	/** Missions paid by this run; 0 on a dry run. */
	paid: number;
	/** Essence credited, daily bonuses included; on a dry run, what would be credited without them. */
	essence: number;
};

// Pays the essence missions completed before the worker paid on completion, in the
// periods still open (today and this week). An ended period is not paid back. Running it
// again pays nothing: every payout goes through the claim row.
export class CreditCompletedMissions {
	constructor(
		private readonly catalog: MissionCatalogRepository,
		private readonly unpaid: UnpaidCompletionSource,
		private readonly payout: MissionPayout,
		private readonly transactions: TransactionRunner,
	) {}

	async run(input: CreditCompletedMissionsInput): Promise<CreditCompletedMissionsResult> {
		const catalog = await this.catalog.findActive();
		const daily = currentMissions(catalog, "daily", input.now);
		const weekly = currentMissions(catalog, "weekly", input.now);
		const dailyIds = daily.missions.map((mission) => mission.id);
		const payable = new Map<string, Mission>();
		for (const { periodKey, missions } of [daily, weekly]) {
			for (const mission of missions) {
				if (mission.reward.type === "essence") payable.set(`${mission.id}|${periodKey}`, mission);
			}
		}

		const rows = (await this.unpaid.find([daily.periodKey, weekly.periodKey])).filter((row) =>
			payable.has(`${row.missionId}|${row.periodKey}`),
		);
		const result: CreditCompletedMissionsResult = {
			unpaid: rows.length,
			players: new Set(rows.map((row) => row.userId)).size,
			paid: 0,
			essence: 0,
		};

		for (const row of rows) {
			const mission = payable.get(`${row.missionId}|${row.periodKey}`) as Mission;
			const amount = mission.reward.type === "essence" ? mission.reward.amount : 0;
			if (input.dryRun) {
				result.essence += amount;
				continue;
			}
			const { paid, dailyBonus } = await this.transactions.run((manager) =>
				this.payout.pay(
					{ userId: row.userId, mission, periodKey: row.periodKey, dailyIds },
					manager,
				),
			);
			if (!paid) continue;
			result.paid += 1;
			result.essence += amount + dailyBonus;
		}
		return result;
	}
}
