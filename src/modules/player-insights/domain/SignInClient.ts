export const SIGN_IN_CLIENTS = ["MDPro3", "Android", "Web", "Other"] as const;
export type SignInClient = (typeof SIGN_IN_CLIENTS)[number];

/** One sign-in session (a refresh token family) and the last time it was used. */
export interface SignInSession {
	readonly userAgent: string | null;
	readonly lastAt: Date;
}

/**
 * The client a session signed in from, by its user agent. MDPro3 is a Unity build;
 * the Android app is a web view, so its agent also carries "Mozilla" and is checked first.
 */
export function classifySignInClient(userAgent: string | null): SignInClient {
	if (!userAgent) return "Other";
	if (/UnityPlayer/i.test(userAgent)) return "MDPro3";
	if (/Android/i.test(userAgent)) return "Android";
	if (/Mozilla|Chrome|Safari|Firefox/i.test(userAgent)) return "Web";
	return "Other";
}

export function summarizeSignInClients(
	sessions: readonly SignInSession[],
): { client: SignInClient; sessions: number; lastAt: string }[] {
	const byClient = new Map<SignInClient, { sessions: number; lastAt: Date }>();
	for (const session of sessions) {
		const client = classifySignInClient(session.userAgent);
		const entry = byClient.get(client);
		if (!entry) {
			byClient.set(client, { sessions: 1, lastAt: session.lastAt });
			continue;
		}
		entry.sessions++;
		if (session.lastAt > entry.lastAt) entry.lastAt = session.lastAt;
	}
	return [...byClient.entries()]
		.map(([client, entry]) => ({
			client,
			sessions: entry.sessions,
			lastAt: entry.lastAt.toISOString(),
		}))
		.sort((a, b) => b.sessions - a.sessions || a.client.localeCompare(b.client));
}
