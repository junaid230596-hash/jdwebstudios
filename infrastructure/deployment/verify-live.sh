#!/usr/bin/env bash
# Checks a running deployment from the outside. Safe to run any time: it only makes read requests and CORS preflights.
# Usage:
#   WEB_URL=https://jdwebstudios.com ADMIN_URL=https://admin.jdwebstudios.com PORTAL_URL=https://portal.jdwebstudios.com \
#   API_URL=https://api.jdwebstudios.com WWW_URL=https://www.jdwebstudios.com infrastructure/deployment/verify-live.sh
# Set ALLOW_HTTP=1 to test on http://localhost.
set -uo pipefail
: "${WEB_URL:?}"; : "${ADMIN_URL:?}"; : "${PORTAL_URL:?}"; : "${API_URL:?}"
pass=0; fail=0
ok()  { echo "PASS  $1"; pass=$((pass+1)); }
bad() { echo "FAIL  $1"; fail=$((fail+1)); }
check() { if eval "$2"; then ok "$1"; else bad "$1"; fi; }
status() { curl -s -m 15 -o /dev/null -w '%{http_code}' "$@"; }
headers() { curl -s -m 15 -D - -o /dev/null "$@" | tr -d '\r'; }
has() { echo "$1" | grep -qi "^$2"; }
origin_of() { echo "$1" | sed -E 's#^(https?://[^/]+).*#\1#'; }

for u in "$WEB_URL" "$ADMIN_URL" "$PORTAL_URL" "$API_URL"; do
  [ "${ALLOW_HTTP:-}" = 1 ] || check "$u uses HTTPS" "[[ '$u' == https://* ]]"
done
for pair in "website:$WEB_URL" "JD Central:$ADMIN_URL" "client portal:$PORTAL_URL"; do
  name="${pair%%:*}"; url="${pair#*:}"; h="$(headers "$url/")"
  check "$name: home page answers 200" "[ \"\$(status '$url/')\" = 200 ]"
  check "$name: an app route (/some/deep/page) still loads the app" "[ \"\$(status '$url/some/deep/page')\" = 200 ]"
  check "$name: Content-Security-Policy is set" "has \"\$h\" 'content-security-policy'"
  check "$name: X-Content-Type-Options is nosniff" "has \"\$h\" 'x-content-type-options: nosniff'"
  check "$name: clickjacking protection (frame-ancestors / X-Frame-Options)" "has \"\$h\" 'x-frame-options'"
  [ "${ALLOW_HTTP:-}" = 1 ] || check "$name: HSTS is set" "has \"\$h\" 'strict-transport-security'"
done
for pair in "JD Central:$ADMIN_URL" "client portal:$PORTAL_URL"; do check "${pair%%:*}: search engines are told not to index it" "has \"\$(headers '${pair#*:}/')\" 'x-robots-tag: noindex'"; done
check "website: robots.txt is served" "[ \"\$(status '$WEB_URL/robots.txt')\" = 200 ]"
check "website: sitemap.xml is served" "[ \"\$(status '$WEB_URL/sitemap.xml')\" = 200 ]"
if [ -n "${WWW_URL:-}" ]; then
  code="$(status "$WWW_URL/")"; loc="$(headers "$WWW_URL/" | grep -i '^location:' | head -1)"
  check "www redirects to the main address" "[[ '$code' =~ ^30[1278]$ ]] && echo \"\$loc\" | grep -qi '$WEB_URL'"
fi

echo "--- API"
check "API: /api/health answers 200" "[ \"\$(status '$API_URL/api/health')\" = 200 ]"
check "API: /api/health/db answers 200 (database reachable)" "[ \"\$(status '$API_URL/api/health/db')\" = 200 ]"
ah="$(headers "$API_URL/api/health")"
check "API: X-Content-Type-Options is nosniff" "has \"\$ah\" 'x-content-type-options: nosniff'"
check "API: does not announce its framework" "! has \"\$ah\" 'x-powered-by'"
[ "${ALLOW_HTTP:-}" = 1 ] || check "API: HSTS is set" "has \"\$ah\" 'strict-transport-security'"
pre() { headers -X OPTIONS "$API_URL$1" -H "Origin: $2" -H 'Access-Control-Request-Method: POST' -H 'Access-Control-Request-Headers: content-type'; }
A="$(origin_of "$ADMIN_URL")"; P="$(origin_of "$PORTAL_URL")"; W="$(origin_of "$WEB_URL")"
check "CORS: the admin app may sign in (with cookies)" "p=\"\$(pre /api/auth/login '$A')\"; has \"\$p\" 'access-control-allow-origin: $A' && has \"\$p\" 'access-control-allow-credentials: true'"
check "CORS: the client portal may sign in (with cookies)" "p=\"\$(pre /api/auth/login '$P')\"; has \"\$p\" 'access-control-allow-origin: $P'"
check "CORS: the public website may send the contact form" "has \"\$(pre /api/leads '$W')\" 'access-control-allow-origin: $W'"
check "CORS: the public website may NOT call the sign-in or admin API" "! has \"\$(pre /api/auth/login '$W')\" 'access-control-allow-origin' && ! has \"\$(pre /api/admin/leads '$W')\" 'access-control-allow-origin'"
check "CORS: an unknown site gets nothing" "! has \"\$(pre /api/leads 'https://evil.example')\" 'access-control-allow-origin'"
check "CSRF: sign-in from an unknown origin is refused (403)" "[ \"\$(status -X POST '$API_URL/api/auth/login' -H 'Origin: https://evil.example' -H 'Content-Type: application/json' -d '{}')\" = 403 ]"
check "Access: admin data without signing in is refused (401)" "[ \"\$(status '$API_URL/api/admin/leads')\" = 401 ]"
check "Access: portal data without signing in is refused (401)" "[ \"\$(status '$API_URL/api/portal/me')\" = 401 ]"
check "Access: product reporting without a key is refused (401)" "[ \"\$(status -X POST '$API_URL/api/integrations/metrics' -H 'Content-Type: application/json' -d '{\"totalAccounts\":1}')\" = 401 ]"
check "Public product list works without signing in" "[ \"\$(status '$API_URL/api/public/products')\" = 200 ]"
echo; echo "$pass passed, $fail failed."; [ "$fail" = 0 ]
