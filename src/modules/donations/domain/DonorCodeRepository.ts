export interface DonorCodeRepository {
	findCodeByUserId(userId: string): Promise<string | null>;
	findUserIdByCode(code: string): Promise<string | null>;
	/** False when the user already has a code or the code is taken. */
	insert(userId: string, code: string): Promise<boolean>;
}
