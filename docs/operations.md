# Operations

This page is for whoever has to run, configure, migrate or deploy Evolution
API: environment variables, local setup, the two migration paths, the
maintenance scripts, and what the Dockerfile and CI pipeline actually do. For
module layout, the two DataSources, auth and Swagger, see
[architecture.md](architecture.md); for what the domain concepts mean, see
[domain/README.md](domain/README.md).

## Quick path (running locally)

1. Clone with the `evolution-types` submodule: `git submodule update --init --recursive` (it is a git submodule, see `.gitmodules`; the shared schema code lives there).
2. Copy `.env.example` to `.env` and fill in the variables listed below. Never commit `.env`.
3. Start Postgres and Redis: `docker compose up -d` (`docker-compose.yaml`).
4. Install dependencies: `bun install`.
5. Create the shared schema. Its migrations belong to the `evolution-types` package, not to this repository's runner. For a local
   database, run them from the package (`migration:run` in `src/evolution-types/package.json`,
   `synchronize` is off in `src/evolution-types/src/data-source.ts`), or restore a copy of an existing database.
6. Apply the cosmetics migrations and seed them (see [Database and migrations](#database-and-migrations)).
7. Start the dev server: `bun run dev` (watch mode over `src/index.ts`, `package.json`).
8. Swagger UI is served at `/swagger` (see [architecture.md](architecture.md#swagger-and-the-openapi-ratchet)); locally that is `http://localhost:<PORT, default 3000>/swagger`.

Tests, lint and build:

| Command | Runs | Notes |
| --- | --- | --- |
| `bun test` | Unit tests (`bun:test`) | `bunfig.toml` scopes discovery to `./tests`, preloads `tests/setup.ts`, and always runs with coverage (`coverageReporter = ["text"]`). |
| `bun run test:coverage` | Same, with an explicit `--coverage` flag | `package.json` |
| `bun run lint` / `bun run lint:fix` | Biome check / autofix | Also enforced on commit via husky + lint-staged (`package.json`). |
| `bun run build` | `tsc` type-check and emit | `package.json` |

## Environment variables

Names and purpose only — values live in `.env`, never in this repo or this
page. Required/optional and defaults are read from `src/config/index.ts`
unless noted otherwise.

### Server

| Name | Required | Default | Purpose |
| --- | --- | --- | --- |
| `PORT` | Optional | `3000` | Port the Elysia server listens on (`src/server/server.ts`). |
| `NODE_ENV` | Optional | unset | Read directly (not through `ensureEnvVariable`). When exactly `"production"`, the two localhost password-reset frontends are omitted (`src/config/index.ts`). |

### Postgres (shared schema, `evolution-types`)

| Name | Required | Default | Purpose |
| --- | --- | --- | --- |
| `POSTGRES_USER` | Yes* | — | Postgres username. |
| `POSTGRES_PASSWORD` | Yes* | — | Postgres password. |
| `POSTGRES_DB` | Yes* | — | Database name. |
| `POSTGRES_HOST` | Optional | `localhost` | Postgres host. |
| `POSTGRES_PORT` | Optional | `5432` | Postgres port. |
| `SQL_QUERY_LOGGING` | Optional | off | `true` prints every SQL statement the cosmetics DataSource runs (local debugging). Off, only errors, warnings and migrations are logged. The shared evolution-types DataSource sets its own `logging`. |

\* Read directly in `src/evolution-types/src/config`, not through
`ensureEnvVariable` like every other variable below. A missing or wrong value
does not crash at startup — it surfaces later as a connection error (see
[Operational notes](#operational-notes)). `docker-compose.yaml` consumes the
same four names for the local Postgres container.

### Redis

| Name | Required | Default | Purpose |
| --- | --- | --- | --- |
| `REDIS_URL` | Required | — | Connection string for the shared Redis client (`src/shared/redis/redisClient.ts`), backing ranked game tickets, duel reservations and the lightning chat (rate limit and publish), and for the lightning chat subscriber connection. |

### JWT / auth

| Name | Required | Default | Purpose |
| --- | --- | --- | --- |
| `JWT_SECRET` | Required | — | Signing secret for issued tokens. |
| `JWT_ISSUER` | Required | — | `iss` claim / issuer check. |
| `JWT_EXPIRES_IN` | Optional | `24h` | Token lifetime. Must match `\d+[smhd]` (e.g. `30m`, `8h`, `7d`) or startup throws (`src/config/index.ts`). |

### Email — Resend (active sender)

| Name | Required | Default | Purpose |
| --- | --- | --- | --- |
| `RESEND_API_KEY` | Required | — | `ResendEmailSender` (`src/shared/email/infrastructure/ResendEmailSender.ts`), used from `user-router.ts` for password-reset and account emails. |
| `RESEND_FROM_EMAIL` | Required | — | Sender address for those emails. |

### R2 (Cloudflare — cosmetic assets)

| Name | Required | Default | Purpose |
| --- | --- | --- | --- |
| `R2_ACCESS_KEY_ID` | Required | — | R2 credentials for signing and storage (`src/modules/assets/infrastructure/createR2AssetUrlSigner.ts`, `createR2CosmeticAssetStorage.ts`). |
| `R2_SECRET_ACCESS_KEY` | Required | — | Same. |
| `R2_BUCKET` | Required | — | Bucket holding cosmetic asset files. |
| `R2_ENDPOINT` | Required | — | R2 S3-compatible endpoint. |
| `R2_SIGNED_URL_TTL` | Optional | `600` | Seconds a signed asset URL stays valid. |
| `COSMETICS_PUBLIC_BASE_URL` | Optional | unset | Base URL of the CDN route that serves active cosmetics publicly (for example `https://<cdn-host>/cosmetics`). Must be `http(s)`; a trailing slash is stripped. Unset keeps every asset behind signed URLs, exactly as before. |

**Public cosmetic URLs.** When `COSMETICS_PUBLIC_BASE_URL` is set, active cosmetics are
returned as fixed URLs `<COSMETICS_PUBLIC_BASE_URL>/<assetRef><file>` with
`assetsExpiresAt: null`, so browsers and the client's service worker can cache them for
good (an `assetRef` is never reused, so published files never change). Inactive or
unknown cosmetics keep signed URLs. Ownership and equip checks are unchanged.

The CDN serves only the refs listed in the public index, R2 key
`_public/cosmetics-index.json`, body `{"version":1,"assetRefs":["<assetRef>", ...]}`
(sorted, active cosmetics only), outside every prefix `evolution-cosmetics` syncs. The
API rebuilds that index, together with its in-memory set of active refs, at boot (not
awaited: until it lands, everything stays signed), after every successful admin
publish, and after `seed-cosmetics.ts` creates rows. A failed rebuild is logged and keeps
the previous state. With several API instances, only the one that handled a publish
knows the new ref until the others restart; the others keep signing it, which is safe.

### Season

| Name | Required | Default | Purpose |
| --- | --- | --- | --- |
| `SEASON` | Required | — | Parsed as a number (`Number(...)`). The default `season` query parameter across routes; see the glossary in [domain/README.md](domain/README.md). |

### Annulment

| Name | Required | Default | Purpose |
| --- | --- | --- | --- |
| `ANNULMENT_ENABLED` | Optional | `false` | Only the literal string `"true"` enables it. Gates the annulment/reinstatement use cases; see [Operational notes](#operational-notes) and [domain/match-annulment.md](domain/match-annulment.md). |
| `CHAT_ROOMS_ENABLED` | Optional | `false` | Only the literal string `"true"` enables it. Off, every `/chat/rooms` route answers 404. Messages live in Redis for a day (`chat:room:<room>:*` keys) and live events travel on the `chat:rooms` pub/sub channel. The proxy in front of the API must not buffer `/chat/rooms/{room}/stream`. |

### Rewards worker

| Name | Required | Default | Purpose |
| --- | --- | --- | --- |
| `REWARDS_WORKER_ENABLED` | Optional | `false` | Only the literal string `"true"` starts the in-process worker that projects mission progress from `matches` (`src/index.ts`). Safe to enable on several instances: a Postgres advisory lock lets one tick run at a time. |
| `REWARDS_WORKER_INTERVAL_MS` | Optional | `3000` | Pause between ticks. |
| `REWARDS_WORKER_LAG_MS` | Optional | `5000` | Rows younger than this are left for a later tick, so a match whose duels are still being written is never read half-complete. |
| `REWARDS_WORKER_BATCH_SIZE` | Optional | `200` | Maximum rows drained per source per tick. |
| `REWARDS_ACHIEVEMENT_WINDOW_HOURS` | Optional | `168` | How far back, by `unlocked_at`, the worker looks for unlocked achievements whose essence is not credited yet. A row committed later than this after its unlock time is never paid automatically. |

How the worker works, and how to backfill or repair it, is in [rewards.md](rewards.md#the-worker).

### Event run worker

| Name | Required | Default | Purpose |
| --- | --- | --- | --- |
| `EVENT_RUN_WORKER_ENABLED` | Optional | `false` | Only the literal string `"true"` starts the in-process worker (`src/server/server.ts`) that applies event duel results players did not fetch, voids reserved duels the duel server left open for more than 2 hours (logged as an error), and expires idle event runs. `bun run src/worker.ts` always runs it. Safe on several instances: its own advisory lock lets one tick run at a time. |
| `EVENT_RUN_WORKER_INTERVAL_MS` | Optional | `5000` | Pause between ticks. |
| `EVENT_RUN_WORKER_BATCH_SIZE` | Optional | `100` | Maximum duel records applied per tick. |

The rules it applies are in [design/halloween-event-runs.md](design/halloween-event-runs.md#api--event-run-module).

### Lightning worker

| Name | Required | Default | Purpose |
| --- | --- | --- | --- |
| `LIGHTNING_WORKER_ENABLED` | Optional | `false` | Only the literal string `"true"` starts the worker (`src/server/server.ts`, and `src/worker.ts` only when set) that runs lightning tournaments: moves them through their states on the clock, applies the duel records of their games, voids stale ones (logged as an error), pairs idle players and issues their duel reservations, and pays results, season points and essence at completion. Without it no tournament opens, starts or pairs anyone. Safe on several instances: its own advisory lock lets one tick run at a time. |
| `LIGHTNING_WORKER_INTERVAL_MS` | Optional | `5000` | Pause between ticks; also the longest an idle player waits for a pairing. |
| `LIGHTNING_STALE_GAME_MINUTES` | Optional | `45` | Minutes after its reservation was issued that an arena game whose duel never closed is voided (a Swiss game is closed by its round deadline instead). Also used by `GET /lightning/{id}/me`, which applies the caller's game on the spot. |
| `LIGHTNING_BOT_FILL_ENABLED` | Optional | `false` | `true` lets an arena tournament with at least 2 human entries but fewer than `min_players` start: WindBot entrants of its format (`lightning_bot_accounts`) fill it up to `min_players`. Bots play humans and each other in real WindBot duels (needs the duel server with bot-only reserved duels), keep their final position and collect no prize. Off, such a tournament is cancelled. |

The rules it applies are in [design/lightning-tournaments.md](design/lightning-tournaments.md).

### Discord sign-in

| Name | Required | Default | Purpose |
| --- | --- | --- | --- |
| `DISCORD_CLIENT_ID` | Optional | — | Client id of the Discord application. |
| `DISCORD_CLIENT_SECRET` | Optional | — | Client secret of the Discord application. Secret. |
| `DISCORD_REDIRECT_URI` | Optional | — | This API's callback, `https://<api host>/api/v1/auth/discord/callback`. It must be an `http(s)` URL (any other value fails at startup) and match a redirect registered in the Discord application exactly. |

Signing in with Discord is on only when all three are set; with any of them missing the `/auth/discord` routes answer `404`. The frontends a sign-in may return to are listed in `config.discordLogin.frontends`. The flow is described in [architecture.md](architecture.md#signing-in-with-discord).

### Web Push

| Name | Required | Default | Purpose |
| --- | --- | --- | --- |
| `VAPID_PUBLIC_KEY` | Optional | — | VAPID public key (base64url), served by `GET /push/public-key` for browsers to subscribe. |
| `VAPID_PRIVATE_KEY` | Optional | — | VAPID private key (base64url) that signs every push. Secret. |
| `VAPID_SUBJECT` | Optional | — | Contact push services use to reach the sender: a `mailto:` or `https:` URL; any other value fails at startup. |

Push is on only when all three are set; with any of them missing it is off: `GET /push/public-key` answers `{ "publicKey": null }` and the lightning worker sends nothing. Subscriptions are still stored. Generate a key pair once with `bunx web-push generate-vapid-keys` and keep it: changing the keys invalidates every stored subscription. How sends work is in [design/web-push.md](design/web-push.md).

### Community decks worker

| Name | Required | Default | Purpose |
| --- | --- | --- | --- |
| `COMMUNITY_DECKS_WORKER_ENABLED` | Optional | `false` | Only the literal string `"true"` starts the worker (`src/server/server.ts`, and `src/worker.ts` only when set) that syncs legal decks from YGOPRODeck into `community_decks`. Safe on several instances: a session advisory lock lets one sync run at a time. Tell YGOPRODeck before enabling it in production. |
| `COMMUNITY_DECKS_WORKER_INTERVAL_MS` | Optional | `86400000` (24 h) | Minimum time between two syncs, measured from the last stored sync; the worker checks every hour (or every interval, if shorter), so restarts do not trigger extra syncs. |
| `BOT_LOOKS_WORKER_ENABLED` | Optional | `false` | Only the literal string `"true"` starts the worker that makes `bot_loadouts` equal to the looks of `bots/catalog.json` in evolution-assets. It writes only when they differ, and takes a table lock, so several instances are safe. |
| `BOT_LOOKS_WORKER_INTERVAL_MS` | Optional | `600000` (10 min) | Time between two syncs of the bot looks. |
| `COMMUNITY_DECKS_MAX_PAGES` | Optional | `10` | Pages of 20 decks read per YGOPRODeck category per sync. |
| `COMMUNITY_DECKS_EDISON_MIN_VIEWS` | Optional | `100` | Views an Edison upload needs to be stored; tournament categories have no minimum. |

How decks are validated and stored is in [design/community-decks.md](design/community-decks.md).

## Database and migrations

Both DataSources point at the same Postgres instance but track migrations
independently — see [architecture.md](architecture.md#data) for the full
mapping of modules to DataSource.

**Shared schema is migrated from evolution-types.** `src/evolution-types/` is
the schema package this API and EDOpro-server-ts share as a submodule. Its
migrations run with the package's own `migration:run`, never through this
repo's cosmetics runner, and are tracked in its `migrations` table. To change
the shared schema, open a PR in evolution-types, then bump the submodule here
(`git -C src/evolution-types checkout <commit>`, commit the new pointer) so the
tests run against what the image ships. `init.sql` (mounted by `docker-compose.yaml` into the
local Postgres container) only enables the `uuid-ossp` extension and sets the
session timezone to UTC — it does not create schema.

The **cosmetics DataSource** (`src/cosmetics-data-source.ts`) owns its own
migration history in the `cosmetics_migrations` table, with hand-written
migration files under `src/migrations/`:

| Command | `package.json` script | What it does |
| --- | --- | --- |
| `bun run migration:cosmetics:run` | `bun run src/scripts/run-cosmetics-migrations.ts` | `cosmeticsDataSource.runMigrations()` — applies pending migrations. |
| `bun run migration:cosmetics:revert` | `bun run src/scripts/run-cosmetics-migrations.ts --revert` | `cosmeticsDataSource.undoLastMigration()` — reverts the single most recent migration. |
| `bun run seed:cosmetics` | `bun run src/scripts/seed-cosmetics.ts` | Seeds the standard cosmetic set (`SeedStandardCosmetics`). Idempotent — logs `created`/`skipped` counts. |

Migrations are written by hand (`src/scripts/run-cosmetics-migrations.ts`); a
`migration:generate` script is intentionally not provided, since the API runs
on Bun while the shared submodule's own migrations use the TypeORM CLI via
ts-node.

Rules for a new migration, enforced by `tests/unit/migrations/migration-files.test.ts`:

- The file is `<13-digit timestamp>-<description>.ts`, and its `name` is the class
  name ending with that same timestamp (`AddCardFrameCosmeticType1782600000000` in `1782600000000-add-card-frame-cosmetic-type.ts`).
- The timestamp is new. TypeORM orders migrations by it, so a repeated one leaves
  the order to the file names. `1781800000000` is shared by two migrations that are
  already applied; it stays as is and no other exception is allowed.
- Never rename or renumber a migration that has run anywhere: TypeORM records it by
  `name` and would run it again.
- Data that must ship with a deploy (event content, bot looks, prize cosmetics) goes
  in a migration like any schema change, so it lands exactly once and in order. Give
  it its own migration, separate from schema changes, and name it after the data it
  writes (`seed-…`, `add-…-cosmetics`). Data that is safe to rerun on every deploy,
  like the standard cosmetic set, belongs in an idempotent script instead
  (`seed:cosmetics`).

## Scripts

All six scripts live in `src/scripts/`, run through Bun, and open/close their
own DataSource connection.

| Script | Command | Writes | Safety |
| --- | --- | --- | --- |
| `assign-cosmetic.ts` | `bun run assign:cosmetic <userId> <assetRef> <source>` (all three args required) | One `entitlements` row (cosmetics DataSource) | Idempotent: no-ops if the user already has that cosmetic entitlement. Validates `source` against the `EntitlementSource` enum and throws if `assetRef` was not found (seed cosmetics first). The only way to grant an EXCLUSIVE-tier cosmetic. |
| `index-cosmetic-assets.ts` | `bun run index:cosmetic-assets` | `assetFiles` on cosmetics that don't have it yet (cosmetics DataSource) + reads R2 via the asset signer | One-time/backfill indexer. Skips cosmetics that already have `assetFiles` set; no deletes. |
| `rating-compensate.ts` | `bun run rating:compensate` | `reversal` rows in `rating_history` and the `player_ratings` reprojection, via `RatingCompensationPostgresRepository` (shared DataSource) | Reads `matches.anulled = true` (shared schema, read-only). Idempotent: inserts use `ON CONFLICT DO NOTHING` against the unique index `(match_id, user_id, rank_id, kind, cycle)` on `rating_history` (`src/evolution-types/src/entities/RatingHistoryEntity.ts`), so already-compensated matches are skipped. The script's own header comment names an older three-column constraint; the entity is the source of truth. |
| `run-cosmetics-migrations.ts` | see [Database and migrations](#database-and-migrations) | Cosmetics schema DDL | — |
| `seed-cosmetics.ts` | see [Database and migrations](#database-and-migrations) | `catalog` rows (cosmetics DataSource) | Idempotent. |
| `upload-cosmetic-asset.ts` | `bun run upload:cosmetic-asset <local-file> <r2-key> [--replace]` | One R2 object only (no database writes) | Refuses to overwrite an existing object unless `--replace` is passed; rejects keys that are absolute, contain `..`, or have no `/`; verifies the uploaded byte size matches the local file before reporting success. |

None of these six write to the shared schema except `rating-compensate.ts`,
and only to rating history and ratings — never to `matches` or the points
ledger directly.

### Rebuilding `player_stats`

`player_stats` is a projection of the points ledger, keyed by `(user_id, rank_id, season)`
(`src/evolution-types/src/entities/PlayerStatsEntity.ts`). The game server updates it as games finish, and this
API reprojects one key at a time when it annuls or reinstates a match (`reprojectPlayerStats`,
`src/modules/points-ledger/infrastructure/PointsLedgerPostgresRepository.ts`).

There is no script today that rebuilds every row on the rank-keyed schema. The shared package ships
`src/evolution-types/scripts/rebuild-player-stats.sql`, but its header states it must run before the rank
migrations, on the old `ban_list_name` schema, so it does not apply to the current database.

## Deployment

**Dockerfile**: base image `oven/bun`. It copies `package.json`/`bun.lock`,
sets `NODE_ENV=production`, installs `git`, runs `bun install --production`,
copies `src/` and `tsconfig.json`, then clones `evolution-types` fresh with
`git clone --depth 1` from its GitHub URL — **not** the pinned submodule
commit used locally (`.gitmodules`). This means an image build always pulls
whatever is on `evolution-types`' default branch at build time, unlike local
dev's pinned submodule checkout; keep the submodule on that branch's latest
commit so the tests cover what production runs. There is no `tsc build` step in the image:
it runs `bun src/index.ts` directly from source, and exposes port `3000`.

Configuration reaches the container only through environment variables (the
tables above) — the Dockerfile does not bake in secrets, and `.dockerignore`
excludes `src/evolution-types` (cloned fresh in the image) and `.env*`.

**CI** (`.github/workflows/pipeline.yaml`): runs on push/PR to `main`.
Checkout → set up Bun → `git submodule update --init --recursive` → `bun
install` → `bun run lint` → copy `.env.test` to `.env` → `bun test
--runInBand` → `bun run build`. It stops there: **the pipeline does not build
or push a Docker image and does not deploy** — there is no CD step in this
repository.

**Season rollover**: `SEASON` is a plain required environment variable read
once at process startup (`src/config/index.ts`). Nothing in the code rolls
the season automatically; advancing it means changing the `SEASON` value and
restarting/redeploying the process. No in-app rollover endpoint or script was
found in this repository.

## Operational notes

- **Startup order** (`src/index.ts`): shared Postgres DataSource `connect()` → cosmetics Postgres DataSource `initialize()` → Redis `connect()` → Elysia server `listen()`. Each connection is awaited, but a failure is only logged (`.catch(error => logger.error(error))`) — it is not fatal. The HTTP server still starts and listens even if Postgres or Redis failed to connect at boot; a failed connection then surfaces later, per request.
- **Missing required env vars crash startup, not at request time.** `src/config/index.ts` and `src/evolution-types/src/config` are imported eagerly when the process starts; a missing `ensureEnvVariable`-validated variable throws synchronously with `Environment variable <NAME> is not set` before any DataSource or server code runs. `POSTGRES_*` variables are the exception — they are read directly without `ensureEnvVariable`, so a missing or wrong Postgres variable does not crash at startup; it only fails later, when the shared DataSource tries to connect.
- **Annulment switch**: `ANNULMENT_ENABLED` gates `AnnulMatchesUseCase` and `UnannulMatchesUseCase` (`src/server/routes/admin-moderation-router.ts`). See [domain/match-annulment.md](domain/match-annulment.md) for the full flow and idempotency guarantees.
- **Redis dependency**: the list of revoked sign-ins (`session:revoked:*`) is read on every authenticated request but fails open: with Redis down, requests wait at most 250 ms for it and go on, and a revoked device keeps its JWT until Redis returns or the JWT expires (it can no longer renew). Ranked tickets (`ticket`), duel reservations (`reserved-duel`, used by event runs and lightning games) and the lightning chat use Redis. If `REDIS_URL` is wrong or Redis is unreachable, those features fail; every other module uses the Postgres DataSources (see [architecture.md](architecture.md#data)). Chat posts then fail at the rate limit, open chat streams stay open without live events, and the chat history still loads.
- **Lightning chat stream** (`GET /lightning/{id}/chat/stream`): each API instance opens one extra Redis connection, dedicated to the chat subscriptions (a subscribed connection takes no other commands), on the first stream it serves; the connection ends with the process. The stream is Server-Sent Events: whatever sits in front of the API must not buffer the response (the API sends `X-Accel-Buffering: no` and `Cache-Control: no-cache`) and must allow idle reads longer than the 25 s heartbeat (`: ping`). An instance holds at most 3 streams per user and 2,000 in total, then answers 429; the streams of an instance drop when it restarts, and clients reconnect with `Last-Event-ID`.

- **Removed variables and rollback**: versions before the removal of tournaments and SendGrid require
  `TOURNAMENTS_API_URL`, `TOURNAMENTS_WEBHOOK_URL` and the three `SENDGRID_*` variables at startup. Remove them
  from a deployed environment only once a rollback to such a version is no longer possible; otherwise the old
  version fails to start. See [architecture.md](architecture.md) for what was removed.

## Next steps

- Module layout, the two DataSources, auth and Swagger: [architecture.md](architecture.md).
- Domain concepts (seasons, points, ratings, annulment, bans, cosmetics): [domain/README.md](domain/README.md).
- Client-facing ranked tier integration guide: [ranked-tiers.md](ranked-tiers.md).
