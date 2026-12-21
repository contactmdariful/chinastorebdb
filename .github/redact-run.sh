#!/usr/bin/env bash
# The repository is public, so every workflow log is public too.
# Steps run through this shell: their output has phone numbers, e-mail addresses and IP addresses
# (IPv4 and IPv6) replaced before it reaches the log. Use it with:   defaults: run: shell: bash .github/redact-run.sh {0}
set -o pipefail
bash --noprofile --norc -eo pipefail "$1" 2>&1 | sed -uE \
  -e 's/(^|[^0-9])(\+?88)?01[3-9][0-9]{8}([^0-9]|$)/\1[phone]\3/g' \
  -e 's/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/[email]/g' \
  -e 's/([0-9]{1,3}\.){3}[0-9]{1,3}/[ip]/g' \
  -e 's/([0-9A-Fa-f]{1,4}:){3,7}(:?[0-9A-Fa-f]{1,4})?(:[0-9A-Fa-f]{0,4})*/[ip6]/g'
exit "${PIPESTATUS[0]}"
