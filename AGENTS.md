# This repository: chinastorebdb.com (landing-page-only sales site)

Cloned from the Zabely self-hosted project (contactmdariful/zabely-selfhosted, read-only reference; never write there
and never touch zabely.com or the other sites on the same cPanel: naturalcareltd.com, staging.naturalcareltd.com,
qafely.com, zabely.qafely.com).
- Goal: the admin panel stays complete; the public e-commerce storefront (shop, cart, product browsing) is replaced by
  landing pages. Many products and many landing pages; ONE landing page (chosen in admin) answers on the main domain `/`,
  the others live on their own links (/lp/<slug>).
- Fresh install: no products, orders or customers. First super admin comes from the GitHub secrets ADMIN_EMAIL and
  ADMIN_PASSWORD (`php artisan site:create-admin`, no-op once one exists).
- Deploy: GitHub Actions "Deploy to cPanel" (domain chinastorebdb.com). Own folders on the server: chinastore-app,
  chinastore-incoming, cron marker chinastore-scheduler. Secrets: CPANEL_*, DB_*, ADMIN_*. Never put secrets in chat or files.
- Storefront is off: `/` = the landing page chosen in Admin → Landing pages ("Show on main domain", stored in
  `landing_settings` key `home`); shop/cart/product/account addresses redirect to `/` (App.tsx and deploy/web/.htaccess).
  The old storefront components are still in `frontend/src` but no route uses them.
- SMS ends with "chinastorebdb.com" (SMS_SITE in smsText.ts / SmsText.php).
- Meta Pixel / CAPI token are set in Admin → Settings → Meta; nothing is hard-coded.
- "Never redesign" below applies to what was kept (admin, landing pages); removing the storefront is the owner's request.

---- Rules inherited from the original project (still apply where relevant) ----

# Rules for this repository

- Goal: the live ChinaStoreBD, unchanged in design and behaviour, on React + Laravel + MySQL hosted on cPanel.
  Never redesign. `frontend/` changes only where it talks to Supabase.
- The live repo `contactmdariful/zabelycom` and its Supabase project are read-only sources. Never write to them from here.
- MySQL schema mirrors Supabase 1:1: same table and column names, same UUID ids (CHAR(36)). Every Supabase
  public table is in `SupabaseImportPlan::tables()`; `SchemaTest` fails if a table is missing from either side.
- Types: money DECIMAL(12,2); times UTC DATETIME(6) (DB session time_zone +00:00, display Asia/Dhaka in the UI);
  jsonb → JSON; unindexed text stays TEXT (lossless), indexed text becomes VARCHAR and the import fails loudly
  (MySQL strict mode) rather than truncating.
- Postgres partial unique indexes are STORED generated columns + unique index
  (orders.abandoned_phone_key, courier_status_events.accepted_event_key, courier_tracking_messages.dedupe_hash).
  Never write generated columns.
- Postgres defaults that are expressions (now()+24h, CURRENT_DATE in Dhaka, '{}' json) are set by the app.
- Order numbers come from `sequences` (name = order_number) with SELECT … FOR UPDATE inside the order transaction;
  the import sets it to the highest imported number.
- Staff-only data (products.cost_price, couriers.api_key/api_secret, customer phones in public views) must never
  appear in public API resources.
- cPanel limits: no long-running workers. Background work runs from one cron line
  (`* * * * * php artisan schedule:run`), queues are processed with `queue:work --stop-when-empty` from the scheduler.
  One owner-approved exception: the WhatsApp connector (`whatsapp/`, a small Node process on a unix socket) is started
  and kept alive by the scheduler (`App\Support\WhatsApp\WhatsApp::watch`), the same way Hatmee IT Academy runs it on this server.
- Packagist is unreachable from the agent sandbox: dependencies install and tests run in GitHub Actions (MySQL 8 service).
- Backend speaks the Supabase HTTP API (docs/SUPABASE-COMPAT-API.md): /rest/v1 (PostgREST subset), /rest/v1/rpc,
  /functions/v1, /storage/v1, /auth/v1. The frontend keeps supabase-js; only the URL/key change. Match response
  shapes, status codes and error formats exactly — the frontend's behaviour depends on them.
- Access rules live in app/Support/Rest/policies.php as a 1:1 translation of the Supabase RLS policies and column
  grants; every new table needs an entry (a test fails otherwise).
- Storage uploads: supabase-js puts the file in a multipart field named "" which PHP drops. The frontend client must
  rename it (phase 3, client.ts fetch wrapper); the server refuses multipart uploads without a file part.
- Before every merge: review the PR diff against the Supabase originals, fix findings, re-run CI (owner's standing rule).

## Frontend ↔ backend
- `frontend/src/integrations/supabase/backend.ts` decides the backend URL (`VITE_SUPABASE_URL`, empty = same domain) and wraps `fetch` (multipart field rename). `client.ts` only builds the client. Do not hard-code `supabase.co` anywhere.
- `frontend/.lovable/staging/**` and `frontend/supabase/functions/_shared/**` are shared TypeScript the app imports (copied from the live repo); keep their paths so imports stay identical.
- Dev: `php artisan serve` + `npm run dev` (Vite proxies `/auth/v1`, `/rest/v1`, `/storage/v1`, `/functions/v1` to `BACKEND_DEV_URL`, default `http://127.0.0.1:8000`).
- CI job `e2e` runs the app's real client against Laravel (`frontend/e2e/supabase-client.e2e.ts`).
