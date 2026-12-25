#!/usr/bin/env bash
# Installs @canup/ui and @canup/cli from npm into a fresh copy of Canva's
# starter kit and checks them as a developer would meet them: the versions, the
# docs in the package, each action template, and an app's code with the kit's
# own type check and lint.
#
#   scripts/try-from-npm.sh <tag> <version>    such as: next 0.4.0
set -euo pipefail

TAG=${1:?Give the npm tag, such as next}
VERSION=${2:?Give the version the tag should name, such as 0.4.0}
STARTER_KIT=https://github.com/canva-sdks/canva-apps-sdk-starter-kit
PROBE="$(cd "$(dirname "$0")" && pwd)/try-from-npm/probe.tsx"
# npm takes a few minutes to serve a version it has just published.
NPM_WAIT_TRIES=30
NPM_WAIT_SECONDS=20

for package in @canup/ui @canup/cli; do
  for try in $(seq "$NPM_WAIT_TRIES"); do
    [ "$(npm view "$package@$TAG" version --prefer-online 2>/dev/null)" = "$VERSION" ] && break
    [ "$try" = "$NPM_WAIT_TRIES" ] && { echo "npm doesn't serve $package@$TAG as $VERSION yet"; exit 1; }
    sleep "$NPM_WAIT_SECONDS"
  done
done

WORK=$(mktemp -d)
trap 'rm -rf "$WORK"' EXIT
export npm_config_cache="$WORK/npm-cache"
git clone --quiet --depth 1 "$STARTER_KIT" "$WORK/kit"
cd "$WORK/kit"
npm ci --no-audit --no-fund
npm install --no-audit --no-fund "@canup/ui@$TAG"

installed=$(node -p "require('./node_modules/@canup/ui/package.json').version")
[ "$installed" = "$VERSION" ] || { echo "@canup/ui@$TAG is $installed, not $VERSION"; exit 1; }
cli=$(npx --yes "@canup/cli@$TAG" --version)
[ "$cli" = "$VERSION" ] || { echo "@canup/cli@$TAG is $cli, not $VERSION"; exit 1; }

test -f node_modules/@canup/ui/docs/llms.txt
grep -q "These docs are for @canup/ui and @canup/cli $VERSION" node_modules/@canup/ui/docs/llms.txt

# A new action file needs a linked project only to know where actions go: it
# makes no request, so the key is never checked.
mkdir -p canup
echo '{ "appId": "AAFtryFromNpm" }' > canup/canup.json
for language in typescript javascript python; do
  CANUP_API_KEY=unused npx --yes "@canup/cli@$TAG" actions new "try-$language" --language "$language" < /dev/null
done

cp "$PROBE" src/canup_probe.tsx
npm run lint:types
npx eslint --max-warnings=0 src/canup_probe.tsx canup/actions

echo "@canup/ui and @canup/cli $VERSION from npm ($TAG) work in Canva's starter kit."
