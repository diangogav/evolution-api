/** What everyone may know about a donor: who they are, never how much or until when. */
export type ActiveDonor = { userId: string; username: string };

export interface ActiveDonorRepository {
	/** Players whose DONOR tier is active at `at`, each one once. */
	findActiveAt(at: Date): Promise<ActiveDonor[]>;
}
