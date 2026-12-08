import { InvalidArgumentError } from "../../../shared/errors/InvalidArgumentError";
import type { PlayerMatch } from "../domain/PlayerMatch";
import type { Lookalike, PlayTotals } from "../domain/PlayerInsightsRepository";
import {
	buildPlayerActivity,
	PROFILE_DAYS,
	type PlayerActivity,
	type ProfileRange,
	profileRange,
} from "../domain/PlayerProfile";
import type { SignInClient } from "../domain/SignInClient";

export interface PlayerProfileResult {
	account: {
		id: string;
		username: string;
		createdAt: string;
		banned: boolean;
		emailVerified: boolean;
		discordLinked: boolean;
		previousNames: { name: string; changedAt: string }[];
		signInClients: { client: SignInClient; sessions: number; lastAt: string }[];
	} | null;
	name: string;
	from: string;
	to: string;
	totals: PlayerActivity["totals"] & {
		allTimeRankedMatches: number;
		firstPlayedAt: string | null;
		lastPlayedAt: string | null;
	};
	byDay: PlayerActivity["byDay"];
	byFormat: PlayerActivity["byFormat"];
	byClient: PlayerActivity["byClient"];
	rivals: PlayerActivity["rivals"];
	recentMatches: PlayerActivity["recentMatches"];
	lookalikes: { id: string; username: string; banned: boolean }[];
}

export function resolveProfileRange(now: Date, days: number | undefined): ProfileRange {
	const count = days ?? PROFILE_DAYS.default;
	if (!Number.isInteger(count) || count < 1 || count > PROFILE_DAYS.max) {
		throw new InvalidArgumentError(`days must be an integer between 1 and ${PROFILE_DAYS.max}`);
	}
	return profileRange(now, count);
}

export function profileResult(input: {
	account: PlayerProfileResult["account"];
	name: string;
	range: ProfileRange;
	matches: readonly PlayerMatch[];
	totals: PlayTotals;
	lookalikes: readonly Lookalike[];
}): PlayerProfileResult {
	const activity = buildPlayerActivity(input.matches, input.range);
	return {
		account: input.account,
		name: input.name,
		from: input.range.from.toISOString(),
		to: input.range.to.toISOString(),
		totals: {
			...activity.totals,
			allTimeRankedMatches: input.totals.allTimeRankedMatches,
			firstPlayedAt: input.totals.firstPlayedAt?.toISOString() ?? null,
			lastPlayedAt: input.totals.lastPlayedAt?.toISOString() ?? null,
		},
		byDay: activity.byDay,
		byFormat: activity.byFormat,
		byClient: activity.byClient,
		rivals: activity.rivals,
		recentMatches: activity.recentMatches,
		lookalikes: input.lookalikes.map((entry) => ({ ...entry })),
	};
}
