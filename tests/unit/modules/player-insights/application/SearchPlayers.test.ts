import { describe, expect, it } from "bun:test";

import { SearchPlayers } from "../../../../../src/modules/player-insights/application/SearchPlayers";
import { InvalidArgumentError } from "../../../../../src/shared/errors/InvalidArgumentError";
import { LOAD_BOTS } from "../../bot-catalog/fakeBotRoster";
import { FakePlayerInsightsRepository } from "./FakePlayerInsightsRepository";

const NOW = new Date("2026-12-04T18:00:00.000Z");
const CUTOFF = new Date("2026-11-01T00:00:00.000Z");

describe("SearchPlayers", () => {
	it("searches accounts and recent unregistered names with an escaped contains pattern", async () => {
		const repository = new FakePlayerInsightsRepository();

		await new SearchPlayers(repository, CUTOFF, LOAD_BOTS).run({ q: "  dizzy ", now: NOW });

		expect(repository.calls).toEqual([
			{ method: "searchAccounts", args: ["%dizzy%", 20] },
			{
				method: "searchUnregistered",
				args: ["%dizzy%", new Date("2026-11-04T18:00:00.000Z"), 40],
			},
		]);
	});

	it("marks accounts verified by email, Discord or age and keeps banned ones", async () => {
		const repository = new FakePlayerInsightsRepository();
		const base = {
			createdAt: new Date("2026-11-20T00:00:00.000Z"),
			emailVerifiedAt: null,
			discordId: null,
			banned: false,
			lastPlayedAt: null,
			matchedPreviousName: null,
		};
		repository.accountHits = [
			{ ...base, id: "u-1", username: "Dizzy", discordId: "d-1" },
			{ ...base, id: "u-2", username: "dizzy", banned: true },
			{ ...base, id: "u-3", username: "RjDizzy", createdAt: new Date("2026-10-14T00:00:00.000Z") },
		];

		const result = await new SearchPlayers(repository, CUTOFF, LOAD_BOTS).run({
			q: "dizzy",
			now: NOW,
		});

		expect(
			result.accounts.map((account) => [account.username, account.verified, account.banned]),
		).toEqual([
			["Dizzy", true, false],
			["dizzy", false, true],
			["RjDizzy", true, false],
		]);
	});

	it("drops WindBots from unregistered names and names the clients", async () => {
		const repository = new FakePlayerInsightsRepository();
		const lastPlayedAt = new Date("2026-11-29T15:35:24.000Z");
		repository.unregisteredHits = [
			{ name: "Labrynth", games: 300, lastPlayedAt, clients: [""] },
			{ name: "OogaBooga09", games: 108, lastPlayedAt, clients: ["evoduel", "evoduel"] },
			{ name: "Labrynth", games: 1, lastPlayedAt, clients: ["evoduel"] },
			{ name: "Oog", games: 2, lastPlayedAt, clients: [""] },
		];

		const result = await new SearchPlayers(repository, null, LOAD_BOTS).run({ q: "oo", now: NOW });

		expect(result.unregistered).toEqual([
			{
				name: "OogaBooga09",
				games: 108,
				lastPlayedAt: "2026-11-29T15:35:24.000Z",
				clients: ["evoduel"],
			},
			{
				name: "Labrynth",
				games: 1,
				lastPlayedAt: "2026-11-29T15:35:24.000Z",
				clients: ["evoduel"],
			},
			{ name: "Oog", games: 2, lastPlayedAt: "2026-11-29T15:35:24.000Z", clients: ["classic"] },
		]);
	});

	it("rejects a query that is too short or too long without searching", async () => {
		const repository = new FakePlayerInsightsRepository();
		const search = new SearchPlayers(repository, null, LOAD_BOTS);

		await expect(search.run({ q: " a ", now: NOW })).rejects.toThrow(InvalidArgumentError);
		await expect(search.run({ q: "x".repeat(41), now: NOW })).rejects.toThrow(InvalidArgumentError);
		expect(repository.calls).toHaveLength(0);
	});
});
