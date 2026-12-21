import { ActiveDonor, ActiveDonorRepository } from "../domain/ActiveDonorRepository";

export type ActiveDonorsResult = { donors: ActiveDonor[] };

/** The players who carry the donor badge right now. */
export class GetActiveDonors {
	constructor(private readonly donors: ActiveDonorRepository) {}

	async run(at: Date = new Date()): Promise<ActiveDonorsResult> {
		return { donors: await this.donors.findActiveAt(at) };
	}
}
