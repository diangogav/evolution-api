import { NotFoundError } from "../../../shared/errors/NotFoundError";
import { UnprocessableError } from "../../../shared/errors/UnprocessableError";
import { EntitlementSource, GrantCosmeticToUser } from "../../entitlements";
import { EssenceLedgerRepository } from "../domain/EssenceLedgerRepository";
import { Mission, MissionReward } from "../domain/Mission";
import { MissionCatalogRepository } from "../domain/MissionCatalogRepository";
import { MissionClaimRepository } from "../domain/MissionClaimRepository";
import { RewardsProjectionRepository } from "../domain/RewardsProjectionRepository";
import { TransactionRunner } from "../domain/TransactionRunner";
import { currentMissions } from "../domain/currentMissions";
import { MissionPayout } from "./MissionPayout";

export { DAILY_BONUS_ESSENCE } from "./MissionPayout";

export type ClaimMissionInput = { userId: string; code: string; now: Date };
export type ClaimMissionResult = {
	balance: number;
	reward: MissionReward;
	/** Essence credited on top of the reward because this claim completed the day; 0 otherwise, also when the mission was already paid. */
	dailyBonus: number;
};

// Only the current period can be claimed. The rewards worker pays an essence mission as
// soon as it completes, so a claim mostly finds it paid and answers the balance: claiming
// stays for cosmetic rewards and for a completion the worker has not reached yet. A
// cosmetic reward is granted before the claim row is written: the grant is idempotent.
export class ClaimMission {
	private readonly payout: MissionPayout;

	constructor(
		private readonly catalog: MissionCatalogRepository,
		private readonly projection: RewardsProjectionRepository,
		claims: MissionClaimRepository,
		private readonly ledger: EssenceLedgerRepository,
		private readonly grantCosmetic: Pick<GrantCosmeticToUser, "runForUserId">,
		private readonly transactions: TransactionRunner,
	) {
		this.payout = new MissionPayout(claims, ledger);
	}

	async run(input: ClaimMissionInput): Promise<ClaimMissionResult> {
		const catalog = await this.catalog.findActive();
		const located = locate(catalog, input.code, input.now);
		if (!located) throw new NotFoundError(`Mission "${input.code}" not found`);
		const { mission, periodKey, dailyIds } = located;

		const [progress] = await this.projection.loadProgress(input.userId, [
			{ missionId: mission.id, periodKey },
		]);
		if (!progress?.completed) throw new UnprocessableError("Mission not completed");

		if (mission.reward.type === "cosmetic") {
			await this.grantCosmetic.runForUserId({
				userId: input.userId,
				cosmeticId: mission.reward.cosmeticId,
				source: EntitlementSource.CAMPAIGN,
			});
		}

		const { balance, dailyBonus } = await this.transactions.run(async (manager) => {
			const { dailyBonus } = await this.payout.pay(
				{ userId: input.userId, mission, periodKey, dailyIds },
				manager,
			);
			return { balance: await this.ledger.balanceOf(input.userId, manager), dailyBonus };
		});

		return { balance, reward: mission.reward, dailyBonus };
	}
}

type Located = { mission: Mission; periodKey: string; dailyIds: string[] };

// A daily mission is claimable only when it is part of today's draw; a weekly one
// whenever it is active. Anything else looks like it does not exist.
function locate(catalog: Mission[], code: string, now: Date): Located | null {
	const daily = currentMissions(catalog, "daily", now);
	const dailyIds = daily.missions.map((mission) => mission.id);
	const todays = daily.missions.find((mission) => mission.code === code);
	if (todays) return { mission: todays, periodKey: daily.periodKey, dailyIds };

	const weekly = currentMissions(catalog, "weekly", now);
	const thisWeek = weekly.missions.find((mission) => mission.code === code);
	if (thisWeek) return { mission: thisWeek, periodKey: weekly.periodKey, dailyIds };

	return null;
}
