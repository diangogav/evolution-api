import { describe, expect, it } from "bun:test";

import { GetAccountProfile } from "../../../../../src/modules/player-insights/application/GetAccountProfile";
import { GetUnregisteredProfile } from "../../../../../src/modules/player-insights/application/GetUnregisteredProfile";
import type { UnrankedRecord } from "../../../../../src/modules/player-insights/domain/PlayerMatch";
import { InvalidArgumentError } from "../../../../../src/shared/errors/InvalidArgumentError";
import { NotFoundError } from "../../../../../src/shared/errors/NotFoundError";
import { LOAD_BOTS } from "../../bot-catalog/fakeBotRoster";
import { FakePlayerInsightsRepository } from "./FakePlayerInsightsRepository";

const NOW = new Date("2026-12-04T18:00:00.000Z");

function unranked(overrides: Partial<UnrankedRecord>): UnrankedRecord {
	return {
		at: new Date("2026-12-04T01:22:43.000Z"),
		banListName: "2005.04 GOAT",
		playerNames: ["Rictalagate"],
		opponentNames: ["Duelista 7627"],
		playerIds: ["u-ric"],
		opponentIds: [],
		playerClients: ["evoduel"],
		opponentClients: ["evoduel"],
		winnerTeam: 1,
		...overrides,
	};
}

function accountRepository() {
	const repository = new FakePlayerInsightsRepository();
	repository.accounts = [
		{
			id: "u-ric",
			username: "Rictalagate",
			createdAt: new Date("2026-12-04T01:02:00.000Z"),
			emailVerifiedAt: new Date("2026-12-04T01:03:00.000Z"),
			discordId: null,
			banned: false,
		},
	];
	repository.names = [{ name: "Ric", changedAt: new Date("2026-12-04T02:00:00.000Z") }];
	repository.sessions = [{ userAgent: "Mozilla/5.0 (X11; Linux)", lastAt: NOW }];
	repository.ranked = [
		{
			at: new Date("2026-12-04T03:00:00.000Z"),
			banListName: "2026.10 TCG",
			opponentNames: ["Dizzy"],
			opponentIds: ["u-dizzy"],
			won: true,
			client: "evoduel",
		},
	];
	repository.unranked = [
		unranked({}),
		unranked({ opponentNames: ["Labrynth"], opponentClients: [""], winnerTeam: 0 }),
		unranked({ playerIds: ["u-other"], playerNames: ["Someone"] }),
	];
	repository.totals = {
		allTimeRankedMatches: 1,
		firstPlayedAt: new Date("2026-12-04T01:22:43.000Z"),
		lastPlayedAt: new Date("2026-12-04T03:00:00.000Z"),
	};
	repository.similar = [{ id: "u-sim", username: "Rictalagate2", banned: true }];
	return repository;
}

describe("GetAccountProfile", () => {
	it("builds the account's profile from its ranked rows and the unranked rows it is in", async () => {
		const repository = accountRepository();

		const profile = await new GetAccountProfile(repository, LOAD_BOTS).run({
			id: "u-ric",
			days: 2,
			now: NOW,
		});

		expect(profile.account).toEqual({
			id: "u-ric",
			username: "Rictalagate",
			createdAt: "2026-12-04T01:02:00.000Z",
			banned: false,
			emailVerified: true,
			discordLinked: false,
			previousNames: [{ name: "Ric", changedAt: "2026-12-04T02:00:00.000Z" }],
			signInClients: [{ client: "Web", sessions: 1, lastAt: "2026-12-04T18:00:00.000Z" }],
		});
		expect(profile.name).toBe("Rictalagate");
		expect(profile.from).toBe("2026-12-02T18:00:00.000Z");
		expect(profile.totals).toEqual({
			rankedMatches: 1,
			rankedWins: 1,
			unrankedMatches: 2,
			unrankedWins: 1,
			allTimeRankedMatches: 1,
			firstPlayedAt: "2026-12-04T01:22:43.000Z",
			lastPlayedAt: "2026-12-04T03:00:00.000Z",
		});
		expect(profile.rivals.map((rival) => [rival.name, rival.kind])).toEqual([
			["Dizzy", "account"],
			["Duelista 7627", "unregistered"],
			["Labrynth", "bot"],
		]);
		expect(profile.byClient).toEqual([{ client: "evoduel", matches: 3 }]);
		expect(profile.lookalikes).toEqual([{ id: "u-sim", username: "Rictalagate2", banned: true }]);
		expect(repository.calls).toContainEqual({
			method: "lookalikes",
			args: ["Rictalagate", "u-ric", 10],
		});
	});

	it("answers not found for an unknown account and rejects days out of range", async () => {
		const useCase = new GetAccountProfile(accountRepository(), LOAD_BOTS);

		await expect(useCase.run({ id: "ghost", now: NOW })).rejects.toThrow(NotFoundError);
		await expect(useCase.run({ id: "u-ric", days: 366, now: NOW })).rejects.toThrow(
			InvalidArgumentError,
		);
	});

	it("defaults to the last 30 days", async () => {
		const repository = accountRepository();

		const profile = await new GetAccountProfile(repository, LOAD_BOTS).run({
			id: "u-ric",
			now: NOW,
		});

		expect(profile.from).toBe("2026-11-04T18:00:00.000Z");
		expect(profile.byDay).toHaveLength(31);
	});
});

describe("GetUnregisteredProfile", () => {
	it("builds the profile of the matches played under the name on a side without ids", async () => {
		const repository = new FakePlayerInsightsRepository();
		repository.unranked = [
			unranked({
				playerNames: ["OogaBooga09"],
				playerIds: [],
				opponentNames: ["Blackwing"],
				opponentClients: [""],
				winnerTeam: 0,
			}),
			unranked({ playerNames: ["OogaBooga09"], playerIds: ["u-account"] }),
		];

		const profile = await new GetUnregisteredProfile(repository, LOAD_BOTS).run({
			name: "OogaBooga09",
			now: NOW,
		});

		expect(profile.account).toBeNull();
		expect(profile.name).toBe("OogaBooga09");
		expect(profile.totals.unrankedMatches).toBe(1);
		expect(profile.totals.unrankedWins).toBe(1);
		expect(profile.rivals).toEqual([
			{ name: "Blackwing", userId: null, kind: "bot", matches: 1, wins: 1 },
		]);
		expect(repository.calls).toContainEqual({
			method: "lookalikes",
			args: ["OogaBooga09", null, 10],
		});
	});

	it("answers not found when the name has no matches of its own in the range", async () => {
		const repository = new FakePlayerInsightsRepository();
		repository.unranked = [unranked({ playerNames: ["Dizzy"], playerIds: ["u-1"] })];

		await expect(
			new GetUnregisteredProfile(repository, LOAD_BOTS).run({ name: "Dizzy", now: NOW }),
		).rejects.toThrow(NotFoundError);
	});
});
