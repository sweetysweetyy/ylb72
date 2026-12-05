- Mailcraft (Guny): src/guny, URL /guny/*, `.guny-theme` (tokens in guny.css), cron at /api/public/guny-cron-diffusion; `guny_` tables + RPC `guny_claim_next_campaign_schedule` via `gy()` (src/guny/lib/db.ts), `guny-assets` bucket, sender settings in `guny_settings` (never `profiles`); schema applied manually by the user in the Supabase SQL editor.
- Mailgun credentials come only from the Lab's shared `mailgun_connections` row of the owning user, injected per request/run via `withUserMailgun` (AsyncLocalStorage) so the source call sites stay unchanged.

- Guny data access goes through `gy(client)` typed by src/guny/types.ts, which exposes only `guny_*` tables/RPCs, so TypeScript rejects foreign tables; `.guny-theme` is also set on `<body>` (useGunyBodyTheme) for portalled dialogs.
