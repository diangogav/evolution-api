import { AdventCalendar, AdventDoor, AdventPrize, isDoorExtended } from "../domain/AdventCalendar";
import {
	canRollDie,
	DoorProgress,
	DoorStatus,
	doorStatus,
	wonFirstTry,
} from "../domain/DoorProgress";
import { dieBonus } from "../domain/RuneDie";

export type DoorView = {
	day: number;
	status: DoorStatus;
	botName: string;
	prize: AdventPrize;
	attempts: number;
	firstTry: boolean;
	recovered: boolean;
	dieRoll: number | null;
	dieBonus: AdventPrize | null;
	canRoll: boolean;
	duelLive: boolean;
};

export function toDoorView(
	calendar: AdventCalendar,
	door: AdventDoor,
	today: number,
	progress: DoorProgress | null,
	now: Date,
	duelLive = false,
): DoorView {
	const dieRoll = progress?.dieRoll ?? null;
	const extended = isDoorExtended(door, now);
	return {
		day: door.day,
		status: doorStatus(door.day, today, progress, extended),
		botName: door.botName,
		prize: { essence: door.prize.essence, cosmeticIds: [...door.prize.cosmeticIds] },
		attempts: progress?.attempts ?? 0,
		firstTry: progress !== null && wonFirstTry(progress),
		// Clients rebuild a past door's status from this flag, so an extended door reports
		// itself recovered to open there too.
		recovered: Boolean(progress?.recoveredAt) || (extended && door.day < today),
		dieRoll,
		dieBonus: dieRoll === null ? null : dieBonus(calendar.die, dieRoll),
		canRoll: canRollDie(progress),
		duelLive,
	};
}
