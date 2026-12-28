#!/bin/bash
# Runs on the cPanel server (sent by .github/workflows/deploy.yml over SSH).
# Inputs in ~/chinastore-incoming: app.tar.gz (Laravel with vendor), web.tar.gz (React build),
# env.partial (secret .env lines), and with IMPORT=1 also data.sql.gz + storage.tar.gz.
# Env: RELEASE, SITE_URL, DOMAIN, NOINDEX (1/0), IMPORT (1/0), SANDBOX (1/0)
set -euo pipefail
umask 022

# This site has folders of its own (chinastore-app / chinastore-incoming) next to the other sites on the same cPanel,
# so a deploy here can never touch another site's release, .env, storage or scheduler.
APP="$HOME/${APP_DIR_NAME:-chinastore-app}"
IN="$HOME/${INCOMING:-chinastore-incoming}"
LIVE="${LIVE:-1}"
REL="$APP/releases/$RELEASE"
log() { echo "== $*"; }

# ---- PHP for the command line (the site's own PHP is chosen in cPanel)
PHP=""
for p in /opt/cpanel/ea-php83/root/usr/bin/php /opt/alt/php83/usr/bin/php /opt/cpanel/ea-php84/root/usr/bin/php /opt/alt/php84/usr/bin/php; do
  [ -x "$p" ] && PHP="$p" && break
done
[ -n "$PHP" ] || { echo "No PHP 8.3+ binary found"; exit 1; }
log "php: $PHP ($($PHP -r 'echo PHP_VERSION;'))"
missing=""
MODS=$($PHP -m 2>/dev/null | tr 'A-Z' 'a-z')
for e in pdo_mysql mbstring openssl tokenizer xml ctype fileinfo bcmath gd intl curl dom; do
  printf '%s\n' "$MODS" | grep -qx "$e" || missing="$missing $e"
done
[ -z "$missing" ] && log "php extensions ok" || log "WARNING php CLI is missing:$missing"

# ---- Document root of the domain
DOCROOT=""
if command -v uapi >/dev/null; then
  DOCROOT=$(uapi --output=json DomainInfo single_domain_data domain="$DOMAIN" 2>/dev/null | $PHP -r '$j=json_decode(stream_get_contents(STDIN),true); echo $j["result"]["data"]["documentroot"] ?? "";' || true)
fi
if [ -z "$DOCROOT" ]; then
  for d in "$HOME/$DOMAIN" "$HOME/public_html/$DOMAIN"; do [ -d "$d" ] && DOCROOT="$d" && break; done
fi
[ -n "$DOCROOT" ] && [ -d "$DOCROOT" ] || { echo "Document root for $DOMAIN not found. Create the domain in cPanel first."; exit 1; }
case "$DOCROOT" in "$HOME/public_html"|"$HOME/public_html/") echo "Refusing to deploy $DOMAIN into the main public_html (another site lives there)"; exit 1;; esac
case "$DOCROOT" in *"$DOMAIN"*) ;; *) echo "Refusing: the document root ($DOCROOT) does not belong to $DOMAIN"; exit 1;; esac
log "document root: $DOCROOT"

# ---- Layout: shared .env + storage, one folder per release, 'current' points at the live one
mkdir -p "$APP/releases" "$APP/shared/storage/app/public" "$APP/shared/storage/framework/cache/data" \
  "$APP/shared/storage/framework/sessions" "$APP/shared/storage/framework/views" "$APP/shared/storage/logs"
rm -rf "$REL" && mkdir -p "$REL"
tar -xzf "$IN/app.tar.gz" -C "$REL"
rm -rf "$REL/storage" && ln -s "$APP/shared/storage" "$REL/storage"
mkdir -p "$REL/bootstrap/cache"

# ---- .env: secrets from GitHub + fixed values; APP_KEY is kept between deploys
ENVF="$APP/shared/.env"
export ENVF
KEY=""
CATCHUP_LINE=""
[ -f "$ENVF" ] && KEY=$(grep -E '^APP_KEY=.+' "$ENVF" | head -1 || true)
# a code-only deploy keeps the running catch-up window; a new data copy brings its own (or none)
[ -f "$ENVF" ] && [ "${IMPORT:-0}" != "1" ] && CATCHUP_LINE=$(grep -E '^CATCHUP_SINCE=.+' "$ENVF" | head -1 || true)
{
  echo "APP_NAME=ChinaStoreBD"
  echo "APP_ENV=production"
  echo "APP_DEBUG=false"
  echo "APP_URL=$SITE_URL"
  echo "${KEY:-APP_KEY=}"
  echo "LOG_CHANNEL=daily"
  echo "LOG_LEVEL=warning"
  echo "DB_CONNECTION=mariadb"
  echo "DB_HOST=localhost"
  echo "DB_PORT=3306"
  echo "SESSION_DRIVER=database"
  echo "CACHE_STORE=database"
  echo "QUEUE_CONNECTION=database"
  echo "FILESYSTEM_DISK=public"
  # "Forgot password" e-mails through the host's own mail server (cPanel exim): no mailbox or password needed.
  if [ "$LIVE" = "1" ]; then echo "MAIL_MAILER=sendmail"; else echo "MAIL_MAILER=log"; fi
  echo "MAIL_SENDMAIL_PATH=\"/usr/sbin/sendmail -bs -i\""
  echo "MAIL_FROM_ADDRESS=no-reply@${DOMAIN:-chinastorebdb.com}"
  echo "MAIL_FROM_NAME=ChinaStoreBD"
  echo "META_CAPI_QUEUE=true"
  echo "TRUST_CLOUDFLARE=${CLOUDFLARE:-false}"
  [ -n "$CATCHUP_LINE" ] && echo "$CATCHUP_LINE"
  cat "$IN/env.partial"
} > "$ENVF.new"
chmod 600 "$ENVF.new" && mv "$ENVF.new" "$ENVF"
ln -sfn "$ENVF" "$REL/.env"
cd "$REL"
grep -qE '^APP_KEY=.+' "$ENVF" || $PHP artisan key:generate --force --no-interaction

# ---- Database
$PHP artisan migrate --force --no-interaction
if [ "${IMPORT:-0}" = "1" ]; then
  log "loading the data copy"
  CNF=$(mktemp) && chmod 600 "$CNF"
  $PHP -r 'require "vendor/autoload.php"; $e = Dotenv\Dotenv::parse(file_get_contents(getenv("ENVF")));
    printf("[client]\nuser=%s\npassword=\"%s\"\ndatabase=%s\ndefault-character-set=utf8mb4\n", $e["DB_USERNAME"], addcslashes($e["DB_PASSWORD"], "\"\\"), $e["DB_DATABASE"]);' > "$CNF"
  gunzip -c "$IN/data.sql.gz" | mysql --defaults-extra-file="$CNF"
  rm -f "$CNF"
  log "loading the images"
  rm -rf "$APP/shared/storage/app/public.new" && mkdir -p "$APP/shared/storage/app/public.new"
  tar -xzf "$IN/storage.tar.gz" -C "$APP/shared/storage/app/public.new"
  rm -rf "$APP/shared/storage/app/public.old"
  mv "$APP/shared/storage/app/public" "$APP/shared/storage/app/public.old"
  mv "$APP/shared/storage/app/public.new" "$APP/shared/storage/app/public"
  rm -rf "$APP/shared/storage/app/public.old"
  $PHP artisan cache:clear --no-interaction >/dev/null || true
fi

# First admin of a fresh install, then the one-time credentials leave .env again
$PHP artisan site:create-admin --no-interaction || true
sed -i '/^BOOTSTRAP_ADMIN_/d' "$ENVF"

$PHP artisan config:cache --no-interaction
$PHP artisan route:cache --no-interaction || $PHP artisan route:clear --no-interaction

# ---- Switch the live release
ln -sfn "$REL" "$APP/current.tmp" && mv -T "$APP/current.tmp" "$APP/current"
log "release $RELEASE is live"

# ---- Web root: React build + front controller + rules
WEB=$(mktemp -d)
tar -xzf "$IN/web.tar.gz" -C "$WEB"
sed "s#__APP_DIR__#$APP#" "$IN/index.php" > "$WEB/index.php"
[ -f "$IN/user.ini" ] && cp "$IN/user.ini" "$WEB/.user.ini"
if [ -f "$IN/htpasswd" ]; then
  # password lock for a test site; the password file stays outside the web root
  install -m 644 "$IN/htpasswd" "$APP/shared/.htpasswd"   # a password hash; the web server reads it as another user
  {
    printf 'SetEnvIf Request_URI "^/(\\.well-known|rest/v1|auth/v1|functions/v1|storage/v1)/" ALLOW_DCV=1\nAuthType Basic\nAuthName "Staging"\nAuthUserFile %s\nOrder allow,deny\nAllow from env=ALLOW_DCV\nSatisfy any\nRequire valid-user\n\n' "$APP/shared/.htpasswd"
  } > "$WEB/.auth"
  # the certificate authority's domain check must get through the lock
  mkdir -p "$WEB/.well-known" && printf 'Require all granted\n' > "$WEB/.well-known/.htaccess"
fi
if [ "${NOINDEX:-1}" = "1" ]; then
  sed 's|# __NOINDEX__|Header set X-Robots-Tag "noindex, nofollow"|' "$IN/htaccess" > "$WEB/.htaccess"
  printf 'User-agent: *\nDisallow: /\n' > "$WEB/robots.txt"
else
  cp "$IN/htaccess" "$WEB/.htaccess"
fi
[ -f "$WEB/.auth" ] && { cat "$WEB/.auth" "$WEB/.htaccess" > "$WEB/.htaccess.new" && mv "$WEB/.htaccess.new" "$WEB/.htaccess" && rm -f "$WEB/.auth"; }
# Old JS/CSS chunks stay for a week: a visitor whose page was loaded before this deploy still
# finds the chunks it asks for (otherwise the page turns white until a reload).
mkdir -p "$DOCROOT/assets"
cp -a "$WEB/assets/." "$DOCROOT/assets/"
find "$DOCROOT/assets" -type f -mtime +7 -delete
if command -v rsync >/dev/null; then
  rsync -a --delete --exclude=/.well-known --exclude=/cgi-bin --exclude=/storage --exclude=/assets --exclude=/__snapshots --exclude=/.user.ini --exclude=/php.ini --exclude=/error_log "$WEB/" "$DOCROOT/"
else
  find "$DOCROOT" -mindepth 1 -maxdepth 1 ! -name .well-known ! -name cgi-bin ! -name storage ! -name assets ! -name __snapshots ! -name .user.ini ! -name php.ini ! -name error_log -exec rm -rf {} +
  cp -a "$WEB/." "$DOCROOT/"
fi
rm -rf "$WEB"
mkdir -p "$DOCROOT/storage/v1/object"
ln -sfn "$APP/shared/storage/app/public" "$DOCROOT/storage/v1/object/public"

# ---- Scheduler (SMS queue, courier sync, low-stock alert)
# Only the real shop runs the scheduler: a test site never sends SMS, syncs couriers or raises alerts.
if [ "$LIVE" = "1" ]; then
  LINE="* * * * * cd $APP/current && $PHP artisan schedule:run >> /dev/null 2>&1 # chinastore-scheduler"
  # The crontab is shared by every site on this cPanel account: if it cannot be read, leave it alone rather than
  # rewrite it from nothing (that would drop the other sites' scheduler lines).
  CUR=$(crontab -l 2>&1); RC=$?
  if [ $RC -ne 0 ] && ! echo "$CUR" | grep -qi 'no crontab'; then
    log "cron: could not read the crontab, left unchanged (re-run the deploy)"; exit 1
  fi
  ( printf '%s\n' "$CUR" | grep -v 'no crontab for' | grep -v 'chinastore-scheduler' | sed '/^$/d' || true; echo "$LINE" ) | crontab -
  crontab -l | grep -q 'chinastore-scheduler' || { log "cron: the scheduler line was not saved"; exit 1; }
  log "cron installed"
else
  log "test site: scheduler not installed"
fi

# ---- Keep the last 3 releases
ls -1dt "$APP"/releases/* | tail -n +4 | xargs -r rm -rf

rm -rf "$IN"
log "deploy done"
