# Supabase-compatible Laravel backend

## Why

The live frontend talks to Supabase through the official `@supabase/supabase-js` (v2.119) in 118 files:
46 tables via the query builder, 9 RPCs, 16 Edge Functions, 1 storage upload, and supabase auth.
Rewriting those calls risks changing behaviour. Instead, Laravel answers **the same HTTP API** that
supabase-js speaks. The frontend keeps its code; only `SUPABASE_URL` points at `https://chinastorebdb.com`
(and the publishable key becomes this site's public key).

| supabase-js call | HTTP the library sends | Laravel |
|---|---|---|
| `supabase.from(t).select/insert/update/upsert/delete` | `/rest/v1/{t}` (PostgREST syntax) | `RestController` + `TablePolicy` |
| `supabase.rpc(fn, args)` | `POST /rest/v1/rpc/{fn}` | one PHP class per function |
| `supabase.functions.invoke(name)` | `POST /functions/v1/{name}` | one controller per Edge Function |
| `supabase.storage.from(b).upload/getPublicUrl` | `/storage/v1/object/{b}/{path}` | `StorageController` → `storage/app/public/{b}` |
| `supabase.auth.*` | `/auth/v1/token`, `/user`, `/logout`, `/recover` | `GoTrueController` (JWT HS256 + refresh tokens) |

## Auth (GoTrue subset)

- `POST /auth/v1/token?grant_type=password` `{email,password}` → `{access_token, token_type:"bearer", expires_in, expires_at, refresh_token, user}`.
- `POST /auth/v1/token?grant_type=refresh_token` `{refresh_token}` → new pair (old refresh token revoked; reuse of a revoked token revokes the session).
- `GET /auth/v1/user`, `PUT /auth/v1/user` (password/metadata), `POST /auth/v1/logout`, `POST /auth/v1/recover`.
- Access token = JWT HS256 (`sub`, `role: authenticated`, `aud: authenticated`, `email`, `session_id`, `exp` 1 h), signed with `JWT_SECRET`.
- Errors use GoTrue's shape `{code, error_code, msg}` (e.g. 400 `invalid_credentials` "Invalid login credentials").
- Requests without a user JWT are **anon** (the publishable key is accepted as anon).
- Supabase `$2a$` password hashes are verified with `password_verify` and upgraded on first login (`PasswordCheck`).

## Data API (PostgREST subset actually used by the frontend)

Read: `select` with columns, `*`, aliases (`size:sizes(name)`), embedded relations via foreign keys
(many-to-one, one-to-many, nested, many-to-many through a junction), `!inner`; filters `eq neq gt gte lt lte
like ilike is in cs not.* or=(…) and=(…)` on columns and embedded columns (`order_items.status=eq.x`);
`order=col.desc.nullslast` incl. embedded (`referencedTable`), `limit`/`offset` incl. embedded; `Range` header;
`Prefer: count=exact` → `Content-Range: 0-9/123`; `HEAD` for counts only;
`Accept: application/vnd.pgrst.object+json` (single → 406 `PGRST116` when not exactly one row).

Write: `POST` insert (one or many), `PATCH` update with filters, `DELETE` with filters, upsert via
`Prefer: resolution=merge-duplicates` + `on_conflict`, `Prefer: return=representation|minimal`.
Updates and deletes **require at least one filter** (as PostgREST with `db-max-rows`/safe update).

Errors: PostgREST shape `{code, message, details, hint}`.

## Security = the Supabase RLS rules, table by table

`app/Support/Rest/policies.php` is a direct translation of the 89 Supabase policies plus the column grants:

- read: `public` | `public_where` (payment_methods.is_enabled, product_reviews.is_approved, site_settings public keys,
  storefront_revision id=1) | `staff` (has_any_role) | `admin` (super_admin/admin) | `none`.
- write: `staff` | `admin` | `none`, plus validated public inserts (customers, abandoned_checkouts, customer_otps,
  newsletter_subscribers, order_limit_notifications, product_reviews; anon-only: activity_logs, fraud_check_cache).
- hidden columns for everyone through this API: `products.cost_price`, `product_reviews.customer_phone`
  (staff read costs via `rpc/staff_product_costs`, exactly as now).
- Server-only tables (courier_sync_leases, order_sms_jobs, order_sms_dispatch_config): no API access.
- An embedded relation is only returned if the caller may read that table too.

## Database triggers → Laravel

Postgres triggers on `orders`, catalog tables and others (order number, order timeline, storefront revision bump,
updated_at, payment-on-delivery, incomplete-order cleanup, SMS enqueue) become model observers that run inside the
same transaction as the write, whether the write comes from the data API, an RPC or a function.

## Frontend client changes (phase 3, only in src/integrations/supabase/client.ts)

- URL and public key point at this site.
- A `fetch` wrapper renames the multipart file field `""` to `"file"` for `/storage/v1/object/*` uploads
  (PHP ignores form fields with an empty name — verified; without this every admin image upload would fail).
