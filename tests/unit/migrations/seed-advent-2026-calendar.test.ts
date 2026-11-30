import { describe, expect, it, mock } from "bun:test";
import type { QueryRunner } from "typeorm";

import { SeedAdvent2026Calendar1783800200000 } from "../../../src/migrations/1783800200000-seed-advent-2026-calendar";

type Door = { day: number; botName: string; prize: { essence: number; cosmeticIds: string[] } };
type Deck = { id: string; main: number[]; extra: number[] };
type Die = { essence: number[]; rare: { essence: number; cosmeticIds: string[] } };

async function seededParams(): Promise<unknown[]> {
	const query = mock(async (_sql: string, _params?: unknown[]) => undefined);
	await new SeedAdvent2026Calendar1783800200000().up({ query } as unknown as QueryRunner);
	expect(query).toHaveBeenCalledTimes(1);
	return query.mock.calls[0][1] as unknown[];
}

describe("SeedAdvent2026Calendar", () => {
	it("seeds the advent-2026 Goat calendar opening on 1 December at 00:00 UTC", async () => {
		const [id, , , format, startsAt, endsAt, recoveryPrice] = await seededParams();

		expect(id).toBe("advent-2026");
		expect(format).toBe("goat");
		expect(startsAt).toBe("2026-12-01T00:00:00Z");
		expect(new Date(endsAt as string).getTime()).toBeGreaterThan(
			new Date("2026-12-25T00:00:00Z").getTime(),
		);
		expect(recoveryPrice).toBe(60);
	});

	it("numbers the 24 doors 1 to 24, each with a botlist-sized bot name and a paid prize", async () => {
		const params = await seededParams();
		const doors = JSON.parse(params[7] as string) as Door[];

		expect(doors.map((door) => door.day)).toEqual(
			Array.from({ length: 24 }, (_, index) => index + 1),
		);
		expect(new Set(doors.map((door) => door.botName)).size).toBe(24);
		for (const door of doors) {
			// "<token>,ai#<name>" must fit the 20-char join password.
			expect(door.botName.length).toBeLessThanOrEqual(13);
			expect(door.prize.essence).toBeGreaterThan(0);
		}
		expect(doors[5].prize.essence).toBe(80);
		expect(doors[23].prize.essence).toBe(150);
	});

	it("supplies three 40-card decks and a die with one essence value per face 1 to 5", async () => {
		const params = await seededParams();
		const decks = JSON.parse(params[8] as string) as Deck[];
		const die = JSON.parse(params[9] as string) as Die;

		expect(decks.map((deck) => deck.id)).toEqual(["warrior", "spellcaster", "zombie"]);
		for (const deck of decks) expect(deck.main).toHaveLength(40);
		expect(die.essence).toHaveLength(5);
		expect(die.rare.essence).toBeGreaterThan(0);
	});

	it("removes only its own row on revert", async () => {
		const query = mock(async (_sql: string, _params?: unknown[]) => undefined);
		await new SeedAdvent2026Calendar1783800200000().down({ query } as unknown as QueryRunner);

		expect(query.mock.calls[0][0]).toContain('DELETE FROM "advent_calendar_catalog"');
		expect(query.mock.calls[0][1]).toEqual(["advent-2026"]);
	});
});
