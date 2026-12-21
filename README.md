# ChinaStoreBD — self-hosted (React + Laravel + MySQL on cPanel)

The same ChinaStoreBD website — same design, same pages, same features — moved off Lovable/Supabase onto
your own hosting.

| Part | Before | Now |
|---|---|---|
| Website & admin design | React (Lovable) | **The same React code** (`frontend/`), built to static files |
| Backend | Supabase + 22 Edge Functions | **Laravel 13 / PHP 8.3** (`backend/`) |
| Database | Supabase Postgres | **MySQL 8** (or MariaDB 10.6+) |
| Images | Supabase Storage | `backend/storage/app/public/<bucket>/…` → `https://chinastorebdb.com/storage/…` |
| Courier sync, SMS queue, Meta | pg_cron + pg_net | **cPanel Cron Job → Laravel scheduler** |
| Logins & permissions | Supabase Auth + RLS | **Laravel Sanctum + Policies** (same users, same passwords) |

The running site (`contactmdariful/zabelycom`) is **not changed** by this repository. It stays live until
the switch-over night.

## Status

| Phase | What | State |
|---|---|---|
| 1 | MySQL schema (all 57 tables), data import + verification, CI | **done** |
| 2 | Laravel API: auth, permissions, catalog, orders, checkout | next |
| 3 | Frontend: replace the Supabase client with the Laravel API (design untouched) | |
| 4 | Admin: orders, courier booking/sync/returns, stock, reports | |
| 5 | SMS, Meta CAPI, abandoned checkout, cron jobs | |
| 6 | cPanel deploy, full test, switch-over | |

`frontend/` is an exact copy of the live site at `zabelycom@6717ebd` (minus Supabase server code). It still
talks to Supabase until phase 3.

## Data import (phase 1)

```bash
cd backend
php artisan migrate --force
php artisan zabely:import-supabase --force --site-url=https://chinastorebdb.com
php artisan zabely:verify-import          # every table count + money/stock totals must match
php artisan zabely:import-storage         # product images, logos (3 public buckets, ~46 MB)
```

Needs `SUPABASE_DB_URL` (Supabase → Connect → Postgres connection string) and `SUPABASE_URL` in `backend/.env`.
Supabase is only read. The import can be re-run; it empties the MySQL tables first.

A full rehearsal runs in GitHub Actions: **Actions → "Import dry run" → Run workflow** (needs the two values
as repository secrets). Nothing is kept after the run.

## Layout

```
backend/    Laravel app (API, scheduler, import commands, migrations)
frontend/   React app (same design as the live site)
docs/       migration plan and cPanel guide
```
