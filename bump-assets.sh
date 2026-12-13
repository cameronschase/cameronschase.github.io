#!/usr/bin/env bash
# Point every page at the current version of each CSS/JS file
# (style.css?v=<content hash>). Run after editing any of them, before
# committing: Cloudflare and browsers cache these files for hours, and a
# new ?v= is what makes them fetch the new copy.
set -euo pipefail
cd "$(dirname "$0")"
for asset in style.css script.js theme-init.js; do
  hash=$(shasum -a 1 "$asset" | cut -c1-8)
  pattern=$(printf '%s' "$asset" | sed 's/[.]/\\./g')
  sed -i '' -E "s#(href|src)=\"${pattern}(\?v=[0-9a-f]+)?\"#\\1=\"${asset}?v=${hash}\"#g" index.html research.html projects.html photos.html
  echo "  $asset -> ?v=$hash"
done
