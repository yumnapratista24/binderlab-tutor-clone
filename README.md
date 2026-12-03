# binder-tutor

Nuxt 4.7 (Nitro 2 / h3 1) fullstack: student + admin UI in `app/`, API in `server/`, Postgres (Supabase) via Prisma 5. Design docs: `../tutor-standalone-plan/`.

## Setup

```bash
pnpm install
cp .env.example .env      # fill secrets; see backend-plan.md section 1 for the env table
pnpm db:generate
pnpm db:migrate           # prisma migrate deploy (uses DIRECT_URL)
pnpm db:seed              # bot singleton + default LLM profile
pnpm dev
```

### Generate secrets

```bash
openssl rand -hex 32   # NUXT_TUTOR_TOKEN_SECRET, and NUXT_MESSAGE_ENCRYPTION_KEY_V1 (64 hex chars)
uuidgen                # NUXT_TUTOR_BOT_ID (required: boot and db:seed fail without it)
node -e "console.log(Buffer.from(require('bcryptjs').hashSync('PASSWORD',12)).toString('base64'))"   # NUXT_ADMIN_PASSWORD_HASH (base64 of a bcrypt hash)
```

`pnpm db:seed` needs `.nuxt/tsconfig.server.json`, which `postinstall` (`nuxt prepare`) creates. Rate limiters are in-memory per instance. Production boot fails fast when the secrets above, `NUXT_PUBLIC_BASE_URL` (absolute https), `NUXT_BINDERLAB_PLATFORM_SECRET`, `NUXT_OPENROUTER_API_KEY` or `NUXT_SUPABASE_URL` are missing or malformed.

Node `^22.21 || ^24.11 || >=26` is recommended by Nuxt 4.7.

## Scripts

| Command | |
|---|---|
| `pnpm dev` / `build` / `preview` | Nuxt dev / production build (`node-server` preset) / preview |
| `pnpm typecheck` | `nuxt typecheck` (vue-tsc, all tsconfig projects) |
| `pnpm test` / `test:watch` | Vitest: `server` project (node) + `app` project (nuxt env) |
| `pnpm db:generate` / `db:migrate` / `db:migrate:dev` / `db:seed` | Prisma |

## Layout

- `app/`: pages, layouts, components, composables, `lib/tutor` (pure ported logic), `assets/css/tokens.css`
- `server/`: `api/` routes, `lib/`, `services/`, `repositories/`, `auth/`, `utils/`, `plugins/`, `middleware/`
- `i18n/locales/{id,en}/{student,auth,admin}.json`
- `prisma/`: `schema.prisma`, `migrations/` (init, partial indexes, RLS deny-all), `seed.ts`
- `tests/server`, `tests/app`, `tests/e2e`, `tests/fixtures`

Server code may import `@/lib/...` (resolves to `server/`) as well as `~~/server/...`. In `app/`, `@` and `~` are `app/`.

## Environment

All keys are in `.env.example` and mirrored in `runtimeConfig` (`NUXT_*` / `NUXT_PUBLIC_*`). Prisma CLI reads `DATABASE_URL` and `DIRECT_URL` directly from the environment.

Supabase: set `NUXT_SUPABASE_URL` / `NUXT_PUBLIC_SUPABASE_URL` and `NUXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` (the `sb_publishable_...` key from Project Settings -> API Keys). `NUXT_SUPABASE_JWT_SECRET` is optional: only for projects still on the legacy HS256 JWT secret; leave it empty when JWT Signing Keys (ECC/RSA) are used (the server verifies via JWKS).

## Prompt tutor

Lokasi semua prompt, cara mengubahnya, dan catatan untuk riset: [docs/PROMPTS.md](docs/PROMPTS.md).

Manual penggunaan untuk dosen, siswa, dan admin riset: [docs/MANUAL.md](docs/MANUAL.md).
