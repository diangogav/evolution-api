import { PeriodUserStats } from "./PeriodUserStats";
import { UserStats } from "./UserStats";

export type LeaderboardSortBy = "points" | "rating";

export interface UserStatsRepository {
	find(userId: string, banListName: string, season: number): Promise<UserStats | null>;
	/**
	 * The profile of an existing player who has not played the season yet: no
	 * points, wins or losses and no leaderboard position (0), with the
	 * achievements and the Elo they already hold. Null when the user does not exist.
	 */
	findUnplayed(userId: string, season: number): Promise<UserStats | null>;
	leaderboard({
		page,
		limit,
		banListName,
		season,
		sortBy,
	}: {
		page: number;
		limit: number;
		banListName: string;
		season: number;
		sortBy?: LeaderboardSortBy;
	}): Promise<UserStats[]>;
	getBestPlayerOfLastCompletedWeek(): Promise<PeriodUserStats[]>;
}
