// Public surface of the bot-catalog module. Other modules import from here, never
// from its folders; see the module boundaries section of docs/architecture.md.

export { LoadBotRoster } from "./application/LoadBotRoster";
export type { BotCatalogSource, BotLook, CatalogBot, LocalizedName } from "./domain/BotCatalog";
export { type BotRoster, botRoster } from "./domain/BotRoster";
