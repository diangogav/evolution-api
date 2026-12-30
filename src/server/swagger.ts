import swagger from "@elysiajs/swagger";

import packageJson from "../../package.json";
import { EVOLUTION_SCALAR_CSS } from "./swagger-theme";

const DESCRIPTION = [
	"![Evolution YGO](https://evolutionygo.com/logo.svg)",
	"",
	"Backend of the Evolution YGO platform: player accounts, ranked play and tiers, cosmetics and moderation.",
	"",
	"Every endpoint lives under the base path `/api/v1`.",
	"",
	"Endpoints marked with a lock require a JWT sent as `Authorization: Bearer <token>`. Obtain it from the login or register endpoints under Authentication. Administration endpoints additionally require an account with the admin role.",
].join("\n");

const TAGS = [
	{ name: "Player Reports", description: "Private, match-bound opponent reports" },
	{
		name: "Player Reports Admin",
		description: "Private report queue and audited moderator reviews",
	},
	{
		name: "Authentication",
		description: "Registration, login, password recovery and account password management",
	},
	{
		name: "User Management",
		description: "Player profiles, statistics, match history, username and game password",
	},
	{
		name: "Leaderboard",
		description: "Season rankings, player of the week and the ranked tier catalog",
	},
	{ name: "Ranked", description: "Tickets that admit authenticated players into ranked games" },
	{ name: "Achievements", description: "Gameplay achievement catalog and per-player records" },
	{ name: "Statistics", description: "Global and historical duel statistics" },
	{ name: "Ban Lists", description: "Ban lists played during each season" },
	{ name: "Community Decks", description: "Legal community decklists synced from YGOPRODeck" },
	{ name: "My Decks", description: "The caller's decks, synced across their devices" },
	{
		name: "Lightning",
		description:
			"Short arenas: register with a deck, get paired continuously by score, standings and season ranking",
	},
	{
		name: "Chat",
		description: "Public chat rooms whose messages last a day",
	},
	{
		name: "Push Notifications",
		description: "Web Push keys and the browser subscriptions that receive tournament calls",
	},
	{ name: "Cosmetics", description: "Cosmetics catalog, entitlements and player loadouts" },
	{
		name: "Rewards",
		description: "Daily and weekly missions, the essence they pay and the shop that spends it",
	},
	{
		name: "Donations",
		description: "Donor codes and the Ko-fi webhook that turns a donation into donor rewards",
	},
	{ name: "User Bans", description: "Ban, unban and ban history of players (admin only)" },
	{
		name: "Match Moderation",
		description: "Batch annulment and reinstatement of ranked matches (admin only)",
	},
	{
		name: "Cosmetics Admin",
		description: "Cosmetic publishing and grants for the backoffice (admin only)",
	},
	{
		name: "Activity Stats",
		description: "Daily, weekly and monthly server activity for the backoffice (admin only)",
	},
	{
		name: "Player Insights",
		description: "Find players and read their activity for the backoffice (admin only)",
	},
	{
		name: "Economy Stats",
		description: "Essence movements, balances, store sales and buyers (admin only)",
	},
	{
		name: "Advent Stats",
		description: "Advent calendar progress per door and per player (admin only)",
	},
	{
		name: "Event Stats",
		description: "Event catalog and per event run, wave, deck and duel stats (admin only)",
	},
	{
		name: "Chat Admin",
		description: "Reports on chat room messages (admin only)",
	},
	{
		name: "Lightning Admin",
		description: "Scheduling and cancelling lightning tournaments (admin only)",
	},
];

const TAG_GROUPS = [
	{
		name: "Account",
		tags: ["Authentication", "User Management", "Player Reports", "Push Notifications"],
	},
	{ name: "Ranked", tags: ["Leaderboard", "Ranked", "Statistics", "Ban Lists", "Achievements"] },
	{ name: "Decks", tags: ["Community Decks", "My Decks"] },
	{ name: "Play", tags: ["Lightning", "Chat"] },
	{ name: "Cosmetics", tags: ["Cosmetics"] },
	{ name: "Rewards", tags: ["Rewards", "Donations"] },
	{
		name: "Administration",
		tags: [
			"User Bans",
			"Match Moderation",
			"Cosmetics Admin",
			"Activity Stats",
			"Player Insights",
			"Economy Stats",
			"Advent Stats",
			"Event Stats",
			"Lightning Admin",
			"Chat Admin",
			"Player Reports Admin",
		],
	},
];

type SwaggerDocumentation = NonNullable<Parameters<typeof swagger>[0]>["documentation"];

// The OpenAPI types do not know the x-tagGroups extension, so it is added
// through an intersection instead of an inline literal.
const DOCUMENTATION: SwaggerDocumentation & { "x-tagGroups": typeof TAG_GROUPS } = {
	info: {
		title: "Evolution API",
		version: packageJson.version,
		description: DESCRIPTION,
	},
	servers: [
		{ url: "https://api.evolutionygo.com", description: "Production" },
		{ url: "http://localhost:3000", description: "Local development" },
	],
	tags: TAGS,
	// Scalar groups the sidebar tags by domain with this extension.
	"x-tagGroups": TAG_GROUPS,
	components: {
		securitySchemes: {
			bearerAuth: {
				type: "http",
				scheme: "bearer",
				bearerFormat: "JWT",
				description: "JWT returned by the login and register endpoints",
			},
		},
	},
};

// Pinned so the reference does not change with every Scalar release; the
// options below are validated against this version.
const SCALAR_VERSION = "1.72.1";

// The plugin types the Scalar configuration with an older release, so the
// options added since then are declared here.
type ScalarConfig = NonNullable<Parameters<typeof swagger>[0]>["scalarConfig"] & {
	persistAuth?: boolean;
	showDeveloperTools?: "localhost" | "always" | "never";
	agent?: { disabled?: boolean };
	mcp?: { disabled?: boolean };
};

const SCALAR_CONFIG: ScalarConfig = {
	theme: "none",
	customCss: EVOLUTION_SCALAR_CSS,
	layout: "modern",
	darkMode: true,
	defaultOpenAllTags: false,
	favicon: "https://evolutionygo.com/favicon.ico",
	authentication: { preferredSecurityScheme: "bearerAuth" },
	persistAuth: true,
	showDeveloperTools: "never",
	agent: { disabled: true },
	mcp: { disabled: true },
};

export function createSwagger() {
	return swagger({
		documentation: DOCUMENTATION,
		scalarVersion: SCALAR_VERSION,
		scalarConfig: SCALAR_CONFIG,
	});
}
