#!/usr/bin/env bash
# Publishes the npm packages for the release that is checked out:
#   @kodecms/client, create-kodecms-app, and kodecms (the same CLI under the short name).
# Works on macOS, Linux and Windows (WSL or Git Bash).
#
#   git checkout vX.Y.Z
#   scripts/publish-npm.sh            # asks for the token without showing it
#   NPM_TOKEN=... scripts/publish-npm.sh
#
# The token is a short-lived npm "granular access token" with publish rights for
# @kodecms/client, create-kodecms-app and kodecms (and "bypass 2FA" ticked).
# It is kept in a temporary npmrc that is deleted at the end, and never printed.
set -u
ROOT=$(cd "$(dirname "$0")/.." && pwd)
VERSION=$(node -p "require('$ROOT/package.json').version")
TAG=$(git -C "$ROOT" describe --tags --exact-match 2>/dev/null || true)
if [ "$TAG" != "v$VERSION" ]; then
  echo "Check out the release tag first (HEAD is ${TAG:-not a tag}, manifests say $VERSION)." >&2
  exit 1
fi
for p in client cli; do
  v=$(node -p "require('$ROOT/$p/package.json').version")
  [ "$v" = "$VERSION" ] || { echo "$p/package.json is $v, expected $VERSION" >&2; exit 1; }
done

TOKEN=${NPM_TOKEN:-}
if [ -z "$TOKEN" ]; then
  printf 'npm token for KodeCMS %s (hidden): ' "$VERSION"
  read -rs TOKEN; echo
fi
[ -n "$TOKEN" ] || { echo "No token given, nothing published."; exit 1; }

CFG=$(mktemp -d); chmod 700 "$CFG"
printf '//registry.npmjs.org/:_authToken=%s\n' "$TOKEN" > "$CFG/npmrc"; unset TOKEN NPM_TOKEN
export NPM_CONFIG_USERCONFIG="$CFG/npmrc"
ALIAS=$(mktemp -d)
trap 'rm -rf "$CFG" "$ALIAS"' EXIT

echo "npm user: $(npm whoami 2>&1)"
status=0
publish() { # dir label
  if (cd "$1" && npm publish --access public); then echo "✓ $2 $VERSION"; else echo "✗ $2" >&2; status=1; fi
}
# The client is built and tested with the repo's own TypeScript (prepublishOnly runs its tests).
if [ ! -f "$ROOT/node_modules/typescript/bin/tsc" ]; then
  echo "Installing the repo's dependencies for the client build…"
  (cd "$ROOT" && npm ci --ignore-scripts --no-audit --no-fund >/dev/null) || { echo "npm ci failed" >&2; exit 1; }
fi
publish "$ROOT/client" "@kodecms/client"
publish "$ROOT/cli" "create-kodecms-app"
cp -R "$ROOT/cli/." "$ALIAS/"
(cd "$ALIAS" && node -e "const f='package.json',p=require('./'+f);p.name='kodecms';require('fs').writeFileSync(f,JSON.stringify(p,null,2)+'\n')")
publish "$ALIAS" "kodecms"
exit $status
