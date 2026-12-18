import { ConflictError } from "../../../shared/errors/ConflictError";
import { NotFoundError } from "../../../shared/errors/NotFoundError";
import { PaymentRequiredError } from "../../../shared/errors/PaymentRequiredError";
import { EntitlementsGatekeeper, GrantCosmeticToUser, EntitlementSource } from "../../entitlements";
import { essenceLedgerEntry } from "../domain/EssenceLedgerEntry";
import { EssenceLedgerRepository } from "../domain/EssenceLedgerRepository";
import { ShopCatalogRepository } from "../domain/ShopCatalogRepository";
import { TransactionRunner } from "../domain/TransactionRunner";

export type PurchaseCosmeticInput = { userId: string; cosmeticId: string };

// Debit and grant happen under the user's ledger lock: the balance read cannot be
// undercut by a concurrent debit, and the ledger's unique (user, 'purchase', cosmetic)
// key turns a replayed purchase into a conflict instead of a second debit. The grant
// runs on the same transaction manager, so debit and grant commit or roll back together
// and the transaction never waits on a second pool connection.
export class PurchaseCosmetic {
	constructor(
		private readonly shop: ShopCatalogRepository,
		private readonly ledger: EssenceLedgerRepository,
		private readonly gatekeeper: Pick<EntitlementsGatekeeper, "canUse">,
		private readonly grantCosmetic: Pick<GrantCosmeticToUser, "runForUserId">,
		private readonly transactions: TransactionRunner,
	) {}

	async run(input: PurchaseCosmeticInput): Promise<{ balance: number }> {
		const cosmetic = await this.shop.findPurchasableById(input.cosmeticId);
		// A piece without a price (a DONOR one only shown in the shop) is never sold.
		if (!cosmetic || cosmetic.essencePrice === null) {
			throw new NotFoundError(`Cosmetic "${input.cosmeticId}" is not for sale`);
		}
		const price = cosmetic.essencePrice;

		if (await this.gatekeeper.canUse(input.userId, cosmetic)) {
			throw new ConflictError("Cosmetic already owned");
		}

		const balance = await this.transactions.run(async (manager) => {
			await this.ledger.lockUser(input.userId, manager);

			const current = await this.ledger.balanceOf(input.userId, manager);
			if (current < price) throw new PaymentRequiredError("Insufficient essence");

			const debited = await this.ledger.append(
				essenceLedgerEntry({
					userId: input.userId,
					kind: "purchase",
					referenceKey: cosmetic.id,
					delta: -price,
				}),
				manager,
			);
			if (debited === "skipped") throw new ConflictError("Cosmetic already owned");

			await this.grantCosmetic.runForUserId(
				{ userId: input.userId, cosmeticId: cosmetic.id, source: EntitlementSource.PURCHASE },
				manager,
			);
			return this.ledger.balanceOf(input.userId, manager);
		});

		return { balance };
	}
}
