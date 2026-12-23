#!/usr/bin/env bash
# The checks to run before merging (ADR 0191). Needs Node.js 22.23.4 or later.
#
#   scripts/check.sh            what pull request CI ran
#   scripts/check.sh --samples  also builds, tests and serves the generated C#, which needs the .NET SDK
set -euo pipefail
cd "$(dirname "$0")/.."

samples=false
case "${1:-}" in
  "") ;;
  --samples) samples=true ;;
  *) echo "Usage: scripts/check.sh [--samples]" >&2; exit 2 ;;
esac

# A missing snapshot fails instead of being written.
export CI=true ASTRO_TELEMETRY_DISABLED=1 DOTNET_CLI_TELEMETRY_OPTOUT=1 DOTNET_NOLOGO=1

npm ci
npm run check
npm run conformance
tag="v$(node -p "require('./package.json').version")"
if [ -f "docs/releases/$tag.md" ]; then
  node scripts/release-check.mjs "$tag"
fi
(cd website && npm ci && npm run build)

if $samples; then
  npm run compile:samples
  npm run conformance:serve
fi

echo "All checks passed."
