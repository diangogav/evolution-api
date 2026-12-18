import { newDonorCode } from "../domain/DonorCode";
import type { DonorCodeRepository } from "../domain/DonorCodeRepository";

const ATTEMPTS = 5;

// The player's donor code, made on first read. A new code can collide with another
// player's (32^4 codes) or race a second read of the same player: either way the
// insert is refused and the stored code, or a fresh one, is tried again.
export class GetMyDonorCode {
	constructor(
		private readonly codes: DonorCodeRepository,
		private readonly random: () => number = Math.random,
	) {}

	async run(userId: string): Promise<{ code: string }> {
		for (let attempt = 0; attempt < ATTEMPTS; attempt++) {
			const stored = await this.codes.findCodeByUserId(userId);
			if (stored) return { code: stored };
			const code = newDonorCode(this.random);
			if (await this.codes.insert(userId, code)) return { code };
		}
		throw new Error("Could not create a donor code");
	}
}
