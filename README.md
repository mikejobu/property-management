# Property Management

A self-hostable property-management web application covering the day-to-day
work of running a rental portfolio: properties and units, tenants and leases,
rental applications, a rent ledger, maintenance work orders, vendors, owners
and owner statements, documents, calendar/tasks, and reporting with CSV and
JSON export/import.

> Screenshots: placeholder — add dashboard / rent-roll / maintenance screenshots
> under `docs/screenshots/` before pinning this repo.

## Features

- **Portfolio:** owners, properties, units, occupancy, listing status
- **Leasing:** tenants, leases, applications pipeline
- **Money:** rent charges, payments, late fees, bills/expenses, ledger,
  per-property profit & loss, delinquency and rent-roll reports, CSV export
- **Operations:** maintenance work orders, vendors, documents with file
  attachments, calendar reminders/tasks
- **Portability:** full JSON export/import (IDs preserved); money stored as
  integer cents; dates as ISO text; plain SQLite tables, no vendor extensions

## Stack

| Layer | Technology |
|---|---|
| Client | React 19, TypeScript, Tailwind CSS 4, TanStack Query, Recharts, lucide-react |
| Server | TypeScript action handlers with Zod-validated inputs/outputs |
| Database | SQLite via Drizzle ORM (`server/src/schema.ts`, `drizzle/*.sql`) |
| Tooling | Bun / Node 20+, TypeScript 5.6 |

## Architecture

```
client/src/App.tsx     UI: dashboard, sections, forms, reports
client/src/api.ts      Typed RPC client for the server actions
client/src/theme.css   Design tokens (colors, fonts)
server/src/actions.ts  Server actions: CRUD, rent charges, import/export
server/src/schema.ts   Drizzle table definitions (11 tables)
drizzle/*.sql          SQL migrations, applied in filename order
```

The business logic, schema, and UI are standard TypeScript/React/SQLite. The
one host-specific surface is the action wrapper (`defineAction` from
`@hatch/space-sdk`, plus injected `ctx.db` / `ctx.blobs` handles): to self-host,
replace it with a small HTTP server (Express/Fastify/Hono) exposing one route
per action, backed by a Drizzle SQLite instance and disk/S3 blob storage, and
point `client/src/api.ts` at those routes. That wrapper is intentionally not
included as a registry dependency — see `package.json`.

## Run / build

```bash
bun install          # or npm install
bun run typecheck    # tsc --noEmit for client and server
bun run build        # build:server + build:client
```

Create the database by applying `drizzle/*.sql` in order to a new SQLite file:

```bash
sqlite3 app.db < drizzle/0001_initial.sql
sqlite3 app.db < drizzle/0002_property_management_tables.sql
```

Configuration is via environment variables only (see `.env.example`):
`PORT`, `DATABASE_URL`, `BLOB_DIR`, and `SESSION_SECRET` if you add auth.
No secrets are committed; never commit a real `.env` or a populated `app.db`.

## Scope notes

Online rent payments, tenant screening, e-signatures, listing syndication,
bank feeds, and email/SMS notices require third-party services (e.g. Stripe,
TransUnion SmartMove, DocuSign, Plaid); the data model has places for their
results to land, but those integrations are not included.

## License

MIT — see [LICENSE](LICENSE).
