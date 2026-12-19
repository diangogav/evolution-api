import { QueryableManager } from "./EssenceLedgerRepository";

export type UnpaidCompletion = { userId: string; missionId: string; periodKey: string };

// Missions a player completed in the given periods and that have no claim row yet.
export interface UnpaidCompletionSource {
	find(periodKeys: string[], manager?: QueryableManager): Promise<UnpaidCompletion[]>;
}
