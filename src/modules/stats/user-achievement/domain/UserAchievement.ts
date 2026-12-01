import type { BadgeArt } from "../../../achievements";

export class UserAchievement {
	public readonly id: number;
	public readonly icon: string;
	public readonly name: string;
	public readonly labels: string[];
	public readonly unlockedAt: Date;
	public readonly description: string;
	public readonly earnedPoints: number;
	public readonly code: string | null;
	/** Badge artwork URLs; null when the achievement only has its icon glyph. */
	public readonly art: BadgeArt | null;
	/** Season the award was given in; null when the query does not read it. */
	public readonly season: number | null;

	private constructor({
		id,
		icon,
		name,
		labels,
		unlockedAt,
		description,
		earnedPoints,
		code = null,
		art = null,
		season = null,
	}: {
		id: number;
		icon: string;
		name: string;
		labels: string[];
		unlockedAt: Date;
		description: string;
		earnedPoints: number;
		code?: string | null;
		art?: BadgeArt | null;
		season?: number | null;
	}) {
		this.id = id;
		this.icon = icon;
		this.name = name;
		this.labels = labels;
		this.unlockedAt = new Date(unlockedAt);
		this.description = description;
		this.earnedPoints = earnedPoints;
		this.code = code;
		this.art = art;
		this.season = season;
	}

	static create({
		id,
		icon,
		name,
		labels,
		unlockedAt,
		description,
		earnedPoints,
		code = null,
		art = null,
		season = null,
	}: {
		id: number;
		icon: string;
		name: string;
		labels: string[];
		unlockedAt: Date | string;
		description: string;
		earnedPoints: number;
		code?: string | null;
		art?: BadgeArt | null;
		season?: number | null;
	}): UserAchievement {
		return new UserAchievement({
			id,
			icon,
			name,
			labels,
			unlockedAt: new Date(unlockedAt),
			description,
			earnedPoints,
			code,
			art,
			season,
		});
	}

	static from({
		id,
		icon,
		name,
		labels,
		unlockedAt,
		description,
		earnedPoints,
		code = null,
		art = null,
		season = null,
	}: {
		id: number;
		icon: string;
		name: string;
		labels: string[];
		unlockedAt: Date | string;
		description: string;
		earnedPoints: number;
		code?: string | null;
		art?: BadgeArt | null;
		season?: number | null;
	}): UserAchievement {
		return new UserAchievement({
			id,
			icon,
			name,
			labels,
			unlockedAt: new Date(unlockedAt),
			description,
			earnedPoints,
			code,
			art,
			season,
		});
	}

	toJson(): {
		id: number;
		icon: string;
		name: string;
		labels: string[];
		unlockedAt: string;
		description: string;
		earnedPoints: number;
		code: string | null;
		art: BadgeArt | null;
		season: number | null;
	} {
		return {
			id: this.id,
			icon: this.icon,
			name: this.name,
			labels: this.labels,
			unlockedAt: this.unlockedAt.toISOString(),
			description: this.description,
			earnedPoints: this.earnedPoints,
			code: this.code,
			art: this.art,
			season: this.season,
		};
	}
}
