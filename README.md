# BuildScope construction estimator

BuildScope is a review-first quantity and cost estimate workflow for architectural plans. It supports project setup, bounded plan upload validation, traceable takeoff review, documented price selection or CSV import, transparent charges, immutable revisions, and CSV/PDF exports.

> Estimates require appropriate professional review. BuildScope does not certify structural safety, code compliance, tender accuracy, or guaranteed final construction cost.

## Current status

This repository starts as a Vite/React modular frontend with an explicit offline demo mode. It is useful for a new user to complete the labeled sample workflow without paid credentials. The browser adapter validates files and the provider adapter (`src/domain/extractionAdapter.ts`) defines a bounded HTTPS server contract, but no extraction provider credentials or production API are configured here. Arbitrary uploaded plans therefore do **not** receive fabricated quantities. They remain validated uploads until a server adapter is connected.

Accounts, projects, price lists, drawings and revisions are stored in Supabase (Auth, Postgres with Row Level Security, and a private storage bucket). See **[DEPLOYMENT.md](DEPLOYMENT.md)** for setup, the security checklist and known limits. Without Supabase configured the app shows a configuration error and nothing else. `VITE_APP_MODE=demo` enables a simulated sign-in with in-memory data for local development only.

## Requirements and setup

- Node.js 20 or newer
- npm 10 or newer

```sh
npm install
npm run dev
```

Open the local Vite URL, create a project, and answer the questions to get a materials list.

## Commands

```sh
npm run lint       # TypeScript validation
npm run typecheck  # TypeScript validation
npm test           # deterministic domain tests
npm run build      # production build
npm run validate   # typecheck, tests, build, and scan the bundle for secret keys
npm run preview    # serve the production build locally
```

The repository does not contain a `package-lock.json` until `npm install` is run in the target environment. Do not commit credentials. `.env.example` lists safe, non-secret browser settings and server-side provider placeholders.

## How an estimate is made
1. **About**: name, any country in the world (islands and territories included), currency.
2. **Plan** (optional): upload an architectural plan, or skip it.
3. **Questions**: plain questions (what, how big, floors, bedrooms, bathrooms, walls, roof, floors, ceilings). Every answer has a default, so "I'm not sure" works.
4. **Materials**: a full list generated for the country's usual way of building, for example sand, cement, stone, blocks, steel, roofing, pipes, cable, bulbs, doors and windows for a block house, or framing lumber, drywall, sheathing, shingles and nails for a timber-frame house. Every quantity shows how it was worked out, and every item can be edited or unticked.
5. **Prices**: type a price for each item, or download the price sheet, fill the price column and upload it. Prices you enter are remembered per country and filled in on your next project there. A missing price is never counted as free.
6. **Estimate**: optional labour and equipment costs (leave them empty if you don't know them), delivery, tax, overhead, contingency and an optional furnishing budget, each with a stated base.
7. **Export**: save a permanent version and download CSV or PDF.

The estimate is a planning estimate from plain answers, not a quote and not read from the drawing. Two online features run as Supabase Edge Functions with your own API keys: **Find prices online** (Brave Search and Claude, prices kept only when the quote is in the page text, shown with their source) and **Read my plan** (Claude suggests answers from the numbers written on the drawing, and you confirm them). Both are optional, limited per user per day, and set up as described in DEPLOYMENT.md.
## Calculation rules

1. A quantity is checked for non-negative finite input.
2. Waste is applied once: `net quantity × (1 + waste percent / 100)`.
3. Pack-based purchases round that required quantity up to a whole pack.
4. Material cost is `rounded purchase quantity × unit rate`.
5. Labour and equipment are optional amounts in the project currency. If no labour amount is entered, an optional percentage of materials is used instead, never both. Empty means "Not included". Changing the currency empties them.
6. Delivery uses the configured base of materials + labor + equipment.
7. Tax uses the selected visible base.
8. Overhead and contingency use their selected visible bases.
9. All monetary values use integer cents internally and round to two decimals.

Missing quantities, prices, and unresolved review items make an estimate incomplete. They never silently become verified zero-cost items. Currency conversion is not performed silently; an exchange-rate source and date belong in a server price adapter before conversion is enabled.

## Architecture

- `src/App.tsx`: accessible six-step workflow and editable review UI.
- `src/domain/types.ts`: explicit project, drawing, quantity, price, charge, and immutable revision model.
- `src/domain/calculations.ts` and `money.ts`: deterministic quantity, waste, pack rounding, percentage bases, and minor-unit arithmetic.
- `src/domain/uploads.ts`: type/size validation and clearly labeled offline sample boundary.
- `src/domain/extractionAdapter.ts`: HTTPS server provider contract, timeout, failure handling, and structured-output validation.
- `src/domain/parsing.ts`: price CSV schema and row-level validation.
- `src/domain/exports.ts`: revision-snapshot CSV and PDF reports.
- `src/lib/`: Supabase auth, repository (projects, revisions, prices, drawings), autosave, and environment validation.
- `src/components/Landing.tsx` and `src/landing/`: the public landing page and its retailer directory (examples only, no prices).
- `src/components/SettingsScreen.tsx`, `SettingsSecurity.tsx`, `src/lib/account.ts`, `src/lib/avatar.ts`: profile, contact details, picture, email, password, preferences, data export and account deletion.
- `src/components/AdminScreen.tsx`, `AdminSources.tsx`, `AdminPrices.tsx`, `AdminAudit.tsx` and `src/lib/admin.ts`: the admin pages (people, retailer sources, price review, audit trail). Access is decided by database functions. Setup is in DEPLOYMENT.md, steps 2b and 2c.
- `supabase/functions/process-avatar/`: checks an uploaded profile picture on the server before it is used.
- `supabase/migrations/`: database schema, Row Level Security policies and the private storage bucket. Tested in `src/db/rls.test.ts`.
- `vercel.json`: security headers (strict CSP, HSTS) and single-page-app routing.
- `src/domain/fixtures.ts`: deterministic sample drawing, quantity, and demonstration price.
- `src/styles.css`: responsive layout, keyboard-visible focus, labeled controls, and review states.

A server deployment should add authentication, project authorization on every project/document/revision route, private upload storage, malware scanning, server-side PDF/image/page limits, queued extraction with idempotency keys, structured logs without raw drawings, retention/deletion jobs, database migrations, backups, and a health endpoint. Those deployment services are intentionally not implied by this offline frontend.

## Data retention and deployment notes

Project data lives in your Supabase project. Production policy should make active project-file retention configurable, delete derived files with the project, and retain immutable estimate revisions only for the documented business period. Back up the database and object storage together, test restore regularly, and encrypt private uploads at rest and in transit.

## Troubleshooting

- **Extraction is unavailable:** use the offline sample, or configure the HTTPS server provider represented by `extractOnServer`. The UI must continue to label output as unavailable rather than inventing quantities.
- **A plan is rejected:** only PDF, PNG, and JPEG files up to 25 MB are accepted. Check that the file is non-empty and has the correct content type.
- **A price is missing:** select a price with a compatible purchase unit or import a complete CSV row. Different grades and specifications are intentionally not merged.
- **A revision cannot be saved:** resolve missing quantities/prices and review flags shown in the calculation card.
- **PDF differs from a screen preview:** export only after saving. CSV and PDF are generated from the immutable saved revision snapshot, not from changed current inputs.

## Pull request checklist

The feature branch is `codex/construction-estimator`. A remote repository and GitHub credentials were not available in this workspace, so no push or pull request link can be created from here. Before opening one, run `npm run validate`, review the demo-storage limitation, configure the server adapter, and add integration/E2E coverage against the chosen authenticated backend.

