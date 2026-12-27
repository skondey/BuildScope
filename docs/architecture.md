# Architecture and operating assumptions

## Boundary

The application is a browser-deployed modular monolith backed by Supabase for identity, data and private files. The domain layer is pure TypeScript and can be moved behind an API without changing calculation behavior. `src/lib/repository.ts` is the persistence boundary; authorization is enforced by the database, not by the client.

## Extraction

`extractionAdapter.ts` accepts a document identifier, MIME type, and bytes and posts them to a configured HTTPS endpoint with a 30-second default timeout. It rejects non-HTTPS endpoints, non-2xx responses, timeouts, and responses that do not include a document ID, positive page count, quantity objects, and warnings. The provider may classify readable dimensions and elements. It must return source fields and uncertainty; it must not be trusted to perform arithmetic. The UI's sample flow is deterministic and labeled separately from arbitrary upload processing.

A production endpoint must add authentication, file scanning, page/image bounds, request size limits, a queue or idempotency key, retry limits, usage budgets, and a provider-specific schema adapter. Do not send raw private drawings to logs.

## Quantity provenance

Each quantity stores origin (`drawn-fact`, `calculated`, `user-entered`, or `provisional-allowance`), source document/page/reference when known, formula, assumptions, and review status. The application does not infer a physical scale from pixels. Architectural plans are not treated as proof of structural, MEP, soil, reinforcement, or hidden-system quantities.

## Price provenance

Price records retain specification, grade, compatible purchase unit, country, region, currency, source reference, effective and retrieval dates, tax and delivery inclusion, verification status, minimum order, and pack size. CSV values remain preserved after import. Demonstration, user-imported, provisional, and verified statuses are distinct. A future provider adapter must store exchange-rate source/date for every conversion and keep stale thresholds configurable.

## Calculation order

- Waste is applied to the reviewed net quantity once.
- Pack rounding is applied after waste for pack-based items.
- Materials, labor, and equipment are calculated per line.
- Delivery is a percentage of materials + labor + equipment.
- Tax uses its selected base.
- Overhead uses its selected base.
- Contingency uses its selected base.
- Furnishing is separate and included only when enabled, while saved furnishing selections remain on the project.

Money uses integer minor units and two-decimal rounding. The saved revision contains a calculation version, settings, copied quantities, copied prices, documents, project inputs, and totals.

## Scope model

The UI exposes scope groups for site preparation, substructure, structure, walls, floors, roof, waterproofing, openings, plumbing, electrical, HVAC, finishes, external works, landscaping, and optional furnishing. The current sample contains only two quantity lines. Production assemblies should be added as documented data with deductions, grades, exclusions, and a single waste application. Assembly components must be represented so included materials cannot be charged twice.

## Security and retention gap

Authentication is Supabase Auth (email and password, PKCE, email confirmation). Authorization is Row Level Security in Postgres and on the private `drawings` bucket: every row carries `owner_id = auth.uid()` and policies allow only the owner. The browser holds only the public key. Estimate revisions allow insert and select only and a trigger rejects updates, so saved snapshots are immutable. Projects carry a `version` column for optimistic concurrency. `src/db/rls.test.ts` runs the real migration in Postgres and checks cross-user isolation. Still open: account deletion (needs a server function), extraction service authentication, malware scanning of uploads, and a paired database and storage backup and restore test. See DEPLOYMENT.md.
