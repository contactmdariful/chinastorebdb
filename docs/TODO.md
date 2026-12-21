# Open items (tracked so nothing is lost)

| # | Item | Phase |
|---|---|---|
| 1 | ~~client.ts → this site; multipart `""` → `"file"`~~ done (phase 3, `backend.ts`) | 3 |
| 2 | ~~imageUtils thumbnails on this site's URLs~~ done (phase 3) | 3 |
| 3 | Re-sync `frontend/` from the live repo just before switch-over (live site keeps changing) | 6 |
| 4 | `POST /auth/v1/recover` + `/auth/v1/verify` (admin "forgot password" email) — needs SMTP settings on the host | 5 |
| 5 | Apache/LiteSpeed rule: serve `/storage/v1/object/public/*` straight from `storage/app/public` (skip PHP) + `php artisan storage:link` | 6 |
| 6 | 22 Edge Functions → Laravel (`/functions/v1/*`), cron via `schedule:run` | 4–5 |
| 7 | ~~low-stock daily alert via pg_cron SQL~~ done (5a: zabely:low-stock-alert, Settings text) | 5 |
| 8 | 10 frontend test files that read Edge Function / SQL source are excluded in `vitest.config.ts`; re-check each behaviour as a PHP test when its function is ported | 4 |
| 9 | `npm run build` also runs `generate-routes` + `prerender` (they fetch from the backend); run them in the deploy job once Laravel is live | 6 |
| 10 | Customers stay signed in only on the new site's own session: everyone signs in once again after switch-over (Supabase sessions do not carry over) | 6 |
| 11 | ~~place-order after-order effects~~ all on (4b SMS, 4d-3 rating, 4e Meta OrderPlaced) | 4 |
| 12 | `.env` on the host: `TRUST_CLOUDFLARE=true` only if the domain is proxied by Cloudflare | 6 |
| 13 | cPanel Cron Jobs: one line `* * * * * cd ~/zabely/backend && php artisan schedule:run >> /dev/null 2>&1` (runs process-order-sms and later jobs) | 6 |
| 14 | Apache/LiteSpeed must pass the `Authorization` header to PHP (Laravel's `public/.htaccess` rule `RewriteCond %{HTTP:Authorization} .` / `RewriteRule .* - [E=HTTP_AUTHORIZATION:%{HTTP:Authorization}]`): admin sign-in and the Steadfast webhook token depend on it. Check after deploy | 6 |
| 15 | After switch-over: set the Steadfast webhook URL to `https://chinastorebdb.com/functions/v1/courier-webhook` (same Auth Token = Steadfast API Secret) | 6 |
| 16 | Not ported (no caller anywhere): `risk-order-alert` (it also sent the alert to the SMS sender ID instead of an admin phone) and abandoned-checkout `save` | — |
| 17 | Watch PHP worker use after go-live: every storefront Meta event (meta-capi) waits on Facebook (≤ 8 s) inside a PHP worker. If the host's entry-process limit is hit, queue browser events (database queue drained by the scheduler) instead of sending inline | 6 |
| 18 | Not ported: `cooldown-notify` (read columns that do not exist; never ran on the live site). The order-limit reminder rows are still stored by place-order | — |
| 19 | After switch-over: Google Merchant / any feed URL → `https://chinastorebdb.com/functions/v1/generate-product-feed`; Search Console sitemap → `https://chinastorebdb.com/sitemap.xml` (the host must send /sitemap.xml and /functions/v1/* to Laravel, not the React index.html) | 6 |
| 20 | ~~Low-stock daily alert time~~ done (5a) | 5 |
| 21 | ~~Mail for "Forgot password"~~ done: the deploy writes MAIL_MAILER=sendmail (host exim, from no-reply@<domain>); switch to SMTP only if deliverability needs it | 6 |
| 22 | Deploy: `.github/workflows/deploy.yml` (Actions → Deploy to cPanel). Layout on the host: `~/zabely-app/{releases,shared/.env,shared/storage,current}`; the domain's document root holds the React build, `index.php` and `.htaccess` from `deploy/web/`. `import_data` replaces the target's data (type the domain in `confirm`); `sandbox` cuts outside services in that copy | 6 |
| 23 | Prerender (`generate-routes` + `prerender`) is not run by the deploy yet (#9): add it once the real domain is live | 6 |
