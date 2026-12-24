#!/usr/bin/env bash
# Puts a version number everywhere it is needed. Run it, commit, then tag that commit.
#   scripts/set-version.sh 1.1.0
set -euo pipefail
[[ "${1:-}" =~ ^[0-9]+\.[0-9]+\.[0-9]+$ ]] || { echo "Usage: $0 X.Y.Z" >&2; exit 1; }
cd "$(dirname "$0")/.."
N='[0-9]+\.[0-9]+\.[0-9]+'
edit() { local f="$1" t; shift; t="$(mktemp)"; sed -E "$@" "$f" > "$t"; cat "$t" > "$f"; rm -f "$t"; }
edit setup.sh "s/(ABYSS_BRANCH:-v)$N/\1$1/"
edit scripts/docker/abyss-spotlight.sh "s/(ABYSS_BRANCH:-v)$N/\1$1/"
edit setup.ps1 "s/(else \{ \"v)$N/\1$1/"
edit scripts/spotlight/spotlight.html "s/(ABYSS_SPOTLIGHT_VERSION = ')$N/\1$1/"
edit package.json "s/(\"version\": \")$N/\1$1/"
for f in setup.sh setup.ps1 SETUP.md scripts/docker/abyss-spotlight.sh scripts/spotlight/{spotlight.html,spotlight-loader.js,spotlight-install.bat}; do
  edit "$f" "s#(spotlight(-loader)?\.(html|css|js)\?v=)$N#\1$1#g"
done
for f in README.md SETUP.md; do edit "$f" "s#(deeper-abyss[@/]v)$N#\1$1#g"; done
echo "Version $1"
