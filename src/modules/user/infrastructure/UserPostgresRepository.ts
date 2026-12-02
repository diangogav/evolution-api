import { dataSource } from "../../../evolution-types/src/data-source";
import { UserProfileEntity } from "../../../evolution-types/src/entities/UserProfileEntity";
import { EmailChanges, EmailTakenError } from "../domain/EmailChanges";
import { pickAccountByEmail } from "../domain/EmailLookup";
import { EmailVerifications } from "../domain/EmailVerifications";
import { User } from "../domain/User";
import { UserRepository, VerifiedDiscordIdentity } from "../domain/UserRepository";
import { VerificationFacts } from "../domain/VerifiedAccount";

// COALESCE keeps the date of an earlier verification.
const MARK_EMAIL_VERIFIED = `UPDATE "users"
SET "email_verified_at" = COALESCE("email_verified_at", $2) WHERE "id" = $1`;

const IS_EMAIL_VERIFIED = `SELECT "email_verified_at" IS NOT NULL AS "verified" FROM "users" WHERE "id" = $1`;

const VERIFICATION_FACTS = `SELECT "email_verified_at", "discord_id", "created_at" FROM "users" WHERE "id" = $1`;

// Deleted users count: the unique index on email covers them too.
const IS_EMAIL_IN_USE = `SELECT 1 FROM "users" WHERE LOWER("email") = LOWER($1) LIMIT 1`;

// The email guard makes a second use of the same link, or a stale one, a no-op.
const CHANGE_EMAIL = `UPDATE "users" SET "email" = $3, "email_verified_at" = $4
WHERE "id" = $1 AND "email" = $2 AND "deleted_at" IS NULL RETURNING "id"`;

// Addresses were stored as typed for years: some carry stray spaces or capitals.
const EMAIL_MATCHES = `LOWER(TRIM(user.email)) = LOWER(TRIM(:email))`;

const UNIQUE_VIOLATION = "23505";

// Banned accounts are soft-deleted and free their name, as the exact-match lookup always did.
const USERNAME_TAKEN = `SELECT 1 FROM "users"
WHERE LOWER("username") = LOWER($1) AND "deleted_at" IS NULL AND ($2::varchar IS NULL OR "id" <> $2)
LIMIT 1`;

// The driver answers timestamps without a time zone as strings in some setups.
function toDate(value: Date | string | null): Date | null {
	if (value === null) return null;
	return value instanceof Date ? value : new Date(value);
}

export class UserPostgresRepository implements UserRepository, EmailVerifications, EmailChanges {
	async isEmailInUse(email: string): Promise<boolean> {
		const rows: unknown[] = await dataSource.query(IS_EMAIL_IN_USE, [email]);

		return rows.length > 0;
	}

	async changeEmail(input: {
		userId: string;
		currentEmail: string;
		newEmail: string;
		verifiedAt: Date;
	}): Promise<boolean> {
		let result: unknown;
		try {
			result = await dataSource.query(CHANGE_EMAIL, [
				input.userId,
				input.currentEmail,
				input.newEmail,
				input.verifiedAt,
			]);
		} catch (error) {
			// Another user took the address between the check and this write.
			const code = (error as { code?: string; driverError?: { code?: string } }).driverError?.code;
			if (code === UNIQUE_VIOLATION || (error as { code?: string }).code === UNIQUE_VIOLATION) {
				throw new EmailTakenError();
			}
			throw error;
		}

		// The pg driver answers an UPDATE ... RETURNING through TypeORM as [rows, count].
		const rows = Array.isArray(result) && Array.isArray(result[0]) ? result[0] : result;
		return Array.isArray(rows) && rows.length > 0;
	}

	async isVerified(userId: string): Promise<boolean> {
		const rows: { verified: boolean }[] = await dataSource.query(IS_EMAIL_VERIFIED, [userId]);

		return rows[0]?.verified === true;
	}

	async verificationFacts(userId: string): Promise<VerificationFacts | null> {
		const rows: {
			email_verified_at: Date | string | null;
			discord_id: string | null;
			created_at: Date | string | null;
		}[] = await dataSource.query(VERIFICATION_FACTS, [userId]);
		const row = rows[0];
		if (!row) return null;

		return {
			emailVerifiedAt: toDate(row.email_verified_at),
			discordId: row.discord_id,
			createdAt: toDate(row.created_at),
		};
	}

	async markVerified(userId: string, at: Date): Promise<void> {
		await dataSource.query(MARK_EMAIL_VERIFIED, [userId, at]);
	}

	async findByEmailOrUsername(email: string, username: string): Promise<User | null> {
		const repository = dataSource.getRepository(UserProfileEntity);
		const userProfileEntity = await repository
			.createQueryBuilder("user")
			.where(EMAIL_MATCHES, { email })
			.orWhere("LOWER(user.username) = LOWER(:username)", { username })
			.getOne();

		if (!userProfileEntity) {
			return null;
		}

		return User.from(userProfileEntity);
	}

	async create(user: User, discord?: VerifiedDiscordIdentity): Promise<void> {
		const repository = dataSource.getRepository(UserProfileEntity);
		const userProfileEntity = repository.create({
			id: user.id,
			username: user.username,
			password: user.password,
			securePassword: user.securePassword,
			email: user.email,
			...(discord
				? { discordId: discord.discordId, emailVerifiedAt: discord.emailVerifiedAt }
				: {}),
		});
		await repository.save(userProfileEntity);
	}

	async findByEmail(email: string): Promise<User | null> {
		const repository = dataSource.getRepository(UserProfileEntity);
		const candidates = await repository
			.createQueryBuilder("user")
			.where(EMAIL_MATCHES, { email })
			.getMany();
		const userProfileEntity = pickAccountByEmail(candidates, email);

		if (!userProfileEntity) {
			return null;
		}

		return User.from(userProfileEntity);
	}

	async findByUsername(username: string): Promise<User | null> {
		const repository = dataSource.getRepository(UserProfileEntity);
		const userProfileEntity = await repository.findOne({
			where: {
				username,
			},
		});

		if (!userProfileEntity) {
			return null;
		}

		return User.from(userProfileEntity);
	}

	async isUsernameTaken(username: string, exceptUserId?: string): Promise<boolean> {
		const rows = (await dataSource.query(USERNAME_TAKEN, [
			username,
			exceptUserId ?? null,
		])) as unknown[];
		return rows.length > 0;
	}

	async findById(id: string): Promise<User | null> {
		const repository = dataSource.getRepository(UserProfileEntity);
		const userProfileEntity = await repository.findOne({
			where: {
				id,
			},
		});

		if (!userProfileEntity) {
			return null;
		}

		return User.from(userProfileEntity);
	}

	async update(user: User): Promise<void> {
		const repository = dataSource.getRepository(UserProfileEntity);

		const updatedUserProfileEntity = repository.create({
			id: user.id,
			username: user.username,
			email: user.email,
			password: user.password,
			securePassword: user.securePassword,
		});

		await repository.save(updatedUserProfileEntity);
	}
}
