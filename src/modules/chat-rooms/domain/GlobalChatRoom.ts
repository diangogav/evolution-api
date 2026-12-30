import { isVerifiedAccount } from "../../user";
import { CHAT_ROOM_WRITER_ALLOWED, type ChatRoom } from "./ChatRoom";

export const GLOBAL_CHAT_ROOM_KEY = "global";

/** The verification cutoff of VERIFIED_ACCOUNT_CUTOFF; null when every account must prove itself. */
export type GlobalChatRoomPolicy = { cutoff: Date | null };

// The same rule the duel server applies to room chat: an account nobody can trace back
// to its owner is the throwaway a harasser would use.
export function globalChatRoom(policy: GlobalChatRoomPolicy): ChatRoom {
	return {
		key: GLOBAL_CHAT_ROOM_KEY,
		async writer(_userId, account) {
			return isVerifiedAccount(account.verification, policy.cutoff)
				? CHAT_ROOM_WRITER_ALLOWED
				: "unverified";
		},
	};
}
