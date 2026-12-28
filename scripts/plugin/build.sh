#!/usr/bin/env bash
# Builds the Jellyfin plugin and the catalogue Jellyfin reads to find its versions.
#   scripts/plugin/build.sh [folder]      needs the .NET 10 SDK, python3 and curl
# Attach the two files it writes to the GitHub release of the same version, both of them, when creating it:
# every server looks for manifest.json in the latest release.
set -euo pipefail
cd "$(dirname "$0")/../.."
OUT="${1:-.tmp/plugin}"
REPO="https://github.com/valentingbt/deeper-abyss"
MANIFEST="${ABYSS_MANIFEST:-$REPO/releases/latest/download/manifest.json}"
VERSION="$(python3 -c 'import json; print(json.load(open("package.json"))["version"])')"

mkdir -p "$OUT"
BUILD="$(mktemp -d)"
trap 'rm -rf "$BUILD"' EXIT
dotnet build plugin/src -c Release -o "$BUILD/dll" --nologo -v quiet

# The catalogue keeps the earlier versions. Only a missing file (404) means there is none yet.
code="$(curl -sL -o "$BUILD/manifest.json" -w '%{http_code}' "$MANIFEST")"
case "$code" in
  200) ;;
  404) echo '[]' > "$BUILD/manifest.json" ;;
  *) echo "Could not read the current catalogue ($code): $MANIFEST" >&2; exit 1 ;;
esac

python3 - "$BUILD" "$OUT" "$VERSION" "$REPO" <<'PY'
import datetime, hashlib, json, pathlib, sys, zipfile

build, out, version, repo = pathlib.Path(sys.argv[1]), pathlib.Path(sys.argv[2]), sys.argv[3], sys.argv[4]
archive = out / f"deeper-abyss-{version}.zip"
with zipfile.ZipFile(archive, "w", zipfile.ZIP_DEFLATED) as handle:
    handle.write(build / "dll" / "Jellyfin.Plugin.DeeperAbyss.dll", "Jellyfin.Plugin.DeeperAbyss.dll")
    # The licences of the fonts travel with them
    for licence in ("google-sans-OFL.txt", "material-icons-LICENSE.txt"):
        handle.write(pathlib.Path("fonts") / licence, licence)

known = json.loads((build / "manifest.json").read_text(encoding="utf-8"))
versions = known[0]["versions"] if known else []
entry = {
    "version": f"{version}.0",
    "changelog": f"{repo}/releases/tag/v{version}",
    "targetAbi": "12.0.0.0",
    "sourceUrl": f"{repo}/releases/download/v{version}/{archive.name}",
    "checksum": hashlib.md5(archive.read_bytes()).hexdigest(),
    "timestamp": datetime.datetime.now(datetime.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
}
manifest = [{
    "guid": "6d0b7c0e-3f0a-4f0e-9a51-2c1de0a7b355",
    "name": "Deeper Abyss",
    "description": "A dark, streaming-style theme for Jellyfin 12, on desktop, phone and TV. It updates itself with the other plugins. Based on Abyss by Om Gupta.",
    "overview": "A dark, streaming-style theme for Jellyfin 12",
    "owner": "valentingbt",
    "category": "General",
    "imageUrl": f"https://raw.githubusercontent.com/valentingbt/deeper-abyss/v{version}/docs/logo/plugin.png",
    "versions": [entry] + [v for v in versions if v["version"] != entry["version"]],
}]
(out / "manifest.json").write_text(json.dumps(manifest, indent=2) + "\n", encoding="utf-8")
print(archive, out / "manifest.json", sep="\n")
PY
