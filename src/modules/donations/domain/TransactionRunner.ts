import type { QueryableManager } from "../../../shared/persistence/QueryableManager";

export interface TransactionRunner {
	run<T>(work: (manager: QueryableManager) => Promise<T>): Promise<T>;
}
