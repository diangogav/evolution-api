// Public surface of the achievements module. Other modules import from here, never from
// its folders; see the module boundaries section of docs/architecture.md.

export type { BadgeArt, BadgeArtResolver } from "./domain/badgeArt";
export { createBadgeArtResolver } from "./domain/badgeArt";
