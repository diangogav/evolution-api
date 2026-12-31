import { cosmeticsDataSource } from "../../../cosmetics-data-source";
import { CosmeticType } from "../../catalog";
import {
	BotLoadoutListing,
	BotLoadoutRepository,
	BotLookStore,
} from "../domain/BotLoadoutRepository";
import type { BotLookItem } from "../domain/BotLook";
import { LoadoutItem } from "../domain/Loadout";

const FIND_BY_BOT_NAME = `SELECT "cosmetic_type", "cosmetic_id" FROM "bot_loadouts" WHERE "bot_name" = $1 AND "look" = $2 ORDER BY "cosmetic_type"`;

const LIST = `SELECT "bot_name", "cosmetic_id" FROM "bot_loadouts" ORDER BY "bot_name"`;

const CURRENT = `SELECT bl."bot_name", bl."look", bl."cosmetic_type", c."asset_ref"
FROM "bot_loadouts" bl JOIN "cosmetics" c ON c."id" = bl."cosmetic_id"`;

// unnest pairs each asset reference with the type its slot needs.
const KNOWN = `SELECT DISTINCT c."asset_ref", c."type"
FROM unnest($1::varchar[], $2::varchar[]) AS wanted(asset_ref, cosmetic_type)
JOIN "cosmetics" c ON c."asset_ref" = wanted.asset_ref AND c."type"::text = wanted.cosmetic_type`;

// Two instances that sync at the same time take turns instead of colliding on the key.
const LOCK = `LOCK TABLE "bot_loadouts" IN EXCLUSIVE MODE`;

const DELETE_ALL = `DELETE FROM "bot_loadouts"`;

const INSERT = `INSERT INTO "bot_loadouts" ("bot_name", "look", "cosmetic_type", "cosmetic_id")
SELECT item.bot_name, item.look, c."type", c."id"
FROM unnest($1::varchar[], $2::varchar[], $3::varchar[], $4::varchar[]) AS item(bot_name, look, cosmetic_type, asset_ref)
JOIN "cosmetics" c ON c."asset_ref" = item.asset_ref AND c."type"::text = item.cosmetic_type`;

interface LookRow {
	bot_name: string;
	look: string;
	cosmetic_type: CosmeticType;
	asset_ref: string;
}

export class BotLoadoutPostgresRepository
	implements BotLoadoutRepository, BotLoadoutListing, BotLookStore
{
	async findByBotName(botName: string, look: string): Promise<LoadoutItem[]> {
		const rows: { cosmetic_type: CosmeticType; cosmetic_id: string }[] =
			await cosmeticsDataSource.query(FIND_BY_BOT_NAME, [botName, look]);

		return rows.map((row) => ({ cosmeticType: row.cosmetic_type, cosmeticId: row.cosmetic_id }));
	}

	async list(): Promise<{ botName: string; cosmeticId: string }[]> {
		const rows: { bot_name: string; cosmetic_id: string }[] = await cosmeticsDataSource.query(LIST);

		return rows.map((row) => ({ botName: row.bot_name, cosmeticId: row.cosmetic_id }));
	}

	async current(): Promise<BotLookItem[]> {
		const rows: LookRow[] = await cosmeticsDataSource.query(CURRENT);

		return rows.map((row) => ({
			botName: row.bot_name,
			look: row.look,
			cosmeticType: row.cosmetic_type,
			assetRef: row.asset_ref,
		}));
	}

	async withKnownCosmetic(items: readonly BotLookItem[]): Promise<BotLookItem[]> {
		if (items.length === 0) return [];
		const rows: { asset_ref: string; type: CosmeticType }[] = await cosmeticsDataSource.query(
			KNOWN,
			[items.map((item) => item.assetRef), items.map((item) => item.cosmeticType)],
		);
		const known = new Set(rows.map((row) => `${row.type}\u0000${row.asset_ref}`));

		return items.filter((item) => known.has(`${item.cosmeticType}\u0000${item.assetRef}`));
	}

	// One transaction, so a reader never sees a bot between its old and its new looks.
	async replaceAll(items: readonly BotLookItem[]): Promise<void> {
		await cosmeticsDataSource.transaction(async (manager) => {
			await manager.query(LOCK);
			await manager.query(DELETE_ALL);
			if (items.length === 0) return;
			await manager.query(INSERT, [
				items.map((item) => item.botName),
				items.map((item) => item.look),
				items.map((item) => item.cosmeticType),
				items.map((item) => item.assetRef),
			]);
		});
	}
}
