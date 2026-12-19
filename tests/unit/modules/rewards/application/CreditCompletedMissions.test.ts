import { describe, expect, it } from "bun:test";

import { CreditCompletedMissions } from "../../../../../src/modules/rewards/application/CreditCompletedMissions";
import { MissionPayout } from "../../../../../src/modules/rewards/application/MissionPayout";
import { EssenceLedgerEntry } from "../../../../../src/modules/rewards/domain/EssenceLedgerEntry";
import { QueryableManager } from "../../../../../src/modules/rewards/domain/EssenceLedgerRepository";
import { Mission } from "../../../../../src/modules/rewards/domain/Mission";
import { MissionClaimRepository } from "../../../../../src/modules/rewards/domain/MissionClaimRepository";
import { UnpaidCompletion } from "../../../../../src/modules/rewards/domain/UnpaidCompletionSource";
import { selectDailyMissions } from "../../../../../src/modules/rewards/domain/selectDailyMissions";

function mission(
	code: string,
	reward: Mission["reward"],
	period: Mission["period"] = "daily",
): Mission {
	return {
		id: `id-${code}`,
		code,
		name: { en: code },
		description: { en: code },
		period,
		rule: { metric: "duelsPlayed", target: 1 },
		reward,
		active: true,
		sortOrder: 0,
	};
}

const essence20 = { type: "essence", amount: 20 } as const;
const catalog = [
	mission("a", essence20),
	mission("b", essence20),
	mission("c", essence20),
	mission("weekly", { type: "essence", amount: 100 }, "weekly"),
	mission("weekly_sleeve", { type: "cosmetic", cosmeticId: "sleeve-1" }, "weekly"),
];
const now = new Date("2026-10-23T10:00:00Z");
const today = "2026-10-23";
const week = "2026-W43";
const [first, second, third] = selectDailyMissions(catalog, today);

class Fakes {
	claims = new Set<string>();
	ledger: EssenceLedgerEntry[] = [];
	completions: UnpaidCompletion[] = [];

	readonly claimRepository: MissionClaimRepository = {
		lockUserPeriod: async () => undefined,
		findClaimedMissionIds: async (u, ids, p) =>
			ids.filter((id) => this.claims.has(`${u}|${id}|${p}`)),
		insert: async (u, id, p) => {
			const key = `${u}|${id}|${p}`;
			if (this.claims.has(key)) return "skipped";
			this.claims.add(key);
			return "inserted";
		},
		countClaims: async (u, ids, p) => ids.filter((id) => this.claims.has(`${u}|${id}|${p}`)).length,
	};

	useCase() {
		const ledger = {
			lockUser: async () => undefined,
			append: async (entry: EssenceLedgerEntry) => {
				if (
					this.ledger.some(
						(e) =>
							e.kind === entry.kind &&
							e.referenceKey === entry.referenceKey &&
							e.userId === entry.userId,
					)
				)
					return "skipped" as const;
				this.ledger.push(entry);
				return "inserted" as const;
			},
			balanceOf: async () => 0,
		};
		return new CreditCompletedMissions(
			{ findActive: async () => catalog },
			{
				find: async (keys) =>
					this.completions.filter(
						(row) =>
							keys.includes(row.periodKey) &&
							!this.claims.has(`${row.userId}|${row.missionId}|${row.periodKey}`),
					),
			},
			new MissionPayout(this.claimRepository, ledger),
			{
				run: async <T>(work: (m: QueryableManager) => Promise<T>) =>
					work({ query: async () => [] }),
			},
		);
	}
}

describe("CreditCompletedMissions", () => {
	it("pays the open periods' completed essence missions, the daily bonus too, and nothing on a second run", async () => {
		const fakes = new Fakes();
		fakes.completions = [
			{ userId: "u1", missionId: first.id, periodKey: today },
			{ userId: "u1", missionId: second.id, periodKey: today },
			{ userId: "u1", missionId: third.id, periodKey: today },
			{ userId: "u2", missionId: "id-weekly", periodKey: week },
		];

		const run = await fakes.useCase().run({ now, dryRun: false });
		const again = await fakes.useCase().run({ now, dryRun: false });

		expect(run).toEqual({ unpaid: 4, players: 2, paid: 4, essence: 20 * 3 + 30 + 100 });
		expect(again).toEqual({ unpaid: 0, players: 0, paid: 0, essence: 0 });
		expect(fakes.ledger).toHaveLength(5);
	});

	it("skips an ended day, a daily not drawn today and a cosmetic reward", async () => {
		const fakes = new Fakes();
		const notDrawn = catalog.find(
			(m) => m.period === "daily" && ![first, second, third].includes(m),
		);
		fakes.completions = [
			{ userId: "u1", missionId: first.id, periodKey: "2026-10-22" },
			{ userId: "u1", missionId: "id-weekly_sleeve", periodKey: week },
			...(notDrawn ? [{ userId: "u1", missionId: notDrawn.id, periodKey: today }] : []),
		];

		const run = await fakes.useCase().run({ now, dryRun: false });

		expect(run.paid).toBe(0);
		expect(fakes.ledger).toEqual([]);
	});

	it("only counts on a dry run", async () => {
		const fakes = new Fakes();
		fakes.completions = [{ userId: "u2", missionId: "id-weekly", periodKey: week }];

		const run = await fakes.useCase().run({ now, dryRun: true });

		expect(run).toEqual({ unpaid: 1, players: 1, paid: 0, essence: 100 });
		expect(fakes.ledger).toEqual([]);
		expect(fakes.claims.size).toBe(0);
	});
});
