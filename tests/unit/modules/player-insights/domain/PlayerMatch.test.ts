import { describe, expect, it } from "bun:test";

import {
	classifyRival,
	rankedMatch,
	type UnrankedRecord,
	unrankedMatch,
} from "../../../../../src/modules/player-insights/domain/PlayerMatch";
import { BOTS } from "../../bot-catalog/fakeBotRoster";

const AT = new Date("2026-12-04T20:37:13.000Z");

function unranked(overrides: Partial<UnrankedRecord>): UnrankedRecord {
	return {
		at: AT,
		banListName: "2005.04 GOAT",
		playerNames: ["Rictalagate"],
		opponentNames: ["Duelista 7627"],
		playerIds: ["u-ric"],
		opponentIds: [],
		playerClients: ["evoduel"],
		opponentClients: ["evoduel"],
		winnerTeam: 0,
		...overrides,
	};
}

describe("classifyRival", () => {
	it("calls a side with a registered id an account", () => {
		expect(classifyRival({ names: ["Dizzy"], ids: ["u-1"], clients: [""] }, BOTS)).toEqual({
			name: "Dizzy",
			userId: "u-1",
			kind: "account",
		});
	});

	it("calls a side without id nor client and a WindBot name a bot", () => {
		expect(classifyRival({ names: ["Labrynth"], ids: [], clients: [""] }, BOTS).kind).toBe("bot");
		expect(classifyRival({ names: ["AdvPina"], ids: [], clients: [] }, BOTS).kind).toBe("bot");
		expect(classifyRival({ names: ["Plants & Beasts"], ids: [], clients: [""] }, BOTS).kind).toBe(
			"bot",
		);
	});

	it("calls a guest that sent a client unregistered, even with a bot name", () => {
		expect(classifyRival({ names: ["Labrynth"], ids: [], clients: ["evoduel"] }, BOTS).kind).toBe(
			"unregistered",
		);
		expect(classifyRival({ names: ["Duelista 7627"], ids: [], clients: [""] }, BOTS).kind).toBe(
			"unregistered",
		);
	});

	it("joins a tag team's names and keeps a user id only for a single account", () => {
		expect(
			classifyRival({ names: ["A", "B"], ids: ["u-a", "u-b"], clients: ["", ""] }, BOTS),
		).toEqual({
			name: "A & B",
			userId: null,
			kind: "account",
		});
	});
});

describe("rankedMatch", () => {
	it("reads the row player's result and client", () => {
		expect(
			rankedMatch(
				{
					at: AT,
					banListName: "2026.10 TCG",
					opponentNames: ["Rival"],
					opponentIds: ["u-r"],
					won: true,
					client: null,
				},
				BOTS,
			),
		).toEqual({
			at: AT,
			ranked: true,
			banListName: "2026.10 TCG",
			rival: { name: "Rival", userId: "u-r", kind: "account" },
			won: true,
			client: "classic",
		});
	});
});

describe("unrankedMatch", () => {
	it("finds an account on team 0 by id and wins when team 0 wins", () => {
		const match = unrankedMatch(unranked({}), { kind: "account", id: "u-ric" }, BOTS);

		expect(match).toEqual({
			at: AT,
			ranked: false,
			banListName: "2005.04 GOAT",
			rival: { name: "Duelista 7627", userId: null, kind: "unregistered" },
			won: true,
			client: "evoduel",
		});
	});

	it("finds an account on team 1 and loses when team 0 wins", () => {
		const match = unrankedMatch(
			unranked({
				playerNames: ["Host"],
				playerIds: ["u-host"],
				playerClients: [""],
				opponentNames: ["Rictalagate"],
				opponentIds: ["u-ric"],
			}),
			{ kind: "account", id: "u-ric" },
			BOTS,
		);

		expect(match?.won).toBe(false);
		expect(match?.rival).toEqual({ name: "Host", userId: "u-host", kind: "account" });
		expect(match?.client).toBe("evoduel");
	});

	it("finds an unregistered player by name on a side without ids", () => {
		const match = unrankedMatch(
			unranked({
				playerNames: ["OogaBooga09"],
				playerIds: [],
				opponentNames: ["Blackwing"],
				opponentClients: [""],
				winnerTeam: 1,
			}),
			{ kind: "unregistered", name: "OogaBooga09" },
			BOTS,
		);

		expect(match?.won).toBe(false);
		expect(match?.rival.kind).toBe("bot");
	});

	it("ignores a row where the name belongs to a registered side", () => {
		expect(
			unrankedMatch(
				unranked({ playerNames: ["Dizzy"], playerIds: ["u-1"] }),
				{ kind: "unregistered", name: "Dizzy" },
				BOTS,
			),
		).toBeNull();
	});

	it("answers null when the player is on neither side", () => {
		expect(unrankedMatch(unranked({}), { kind: "account", id: "u-other" }, BOTS)).toBeNull();
	});
});
