export type CatalogRow = {
	id: number;
	code: string;
	icon: string;
	name: string;
	description: string;
	earnedPoints: number;
	/** Folder of the badge artwork in the assets bucket, when the achievement has one. */
	art?: string | null;
	updatedAt: Date;
};

export interface AchievementCatalogRepository {
	/** Gameplay achievements (those with a code), ordered by id. */
	findGameplay(): Promise<CatalogRow[]>;
}
