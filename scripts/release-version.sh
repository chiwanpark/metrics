#!/usr/bin/env bash
set -euo pipefail
cd "$(git rev-parse --show-toplevel)"

current=$(node -p 'require("./package.json").version')
if [ -z "$current" ]; then
    echo "no version in package.json" >&2
    exit 1
fi
if grep -qxF "## $current" CHANGELOG.md && ! git rev-parse -q --verify "refs/tags/v$current" >/dev/null; then
    echo "v$current has no tag yet, so it is still waiting to be released." >&2
    exit 0
fi

section=$(git-cliff --unreleased --bump --strip all 2>/dev/null)
if ! grep -q '^- ' <<<"$section"; then
    echo "Nothing to release since v$current." >&2
    exit 0
fi
next=$(git-cliff --bumped-version 2>/dev/null)
next=${next#v}

npm pkg set version="$next"

unreleased=$(awk '
    $0 == "## Unreleased" { found = 1; next }
    found && /^## / { exit }
    found { print }
' CHANGELOG.md)

if grep -q '[^[:space:]]' <<<"$unreleased"; then
    sed -i "s/^## Unreleased\$/## $next/" CHANGELOG.md
else
    awk '
        $0 == "## Unreleased" { skip = 1; next }
        skip && /^## / { skip = 0 }
        !skip
    ' CHANGELOG.md >CHANGELOG.md.new
    {
        sed '/^## /,$d' CHANGELOG.md.new
        printf '%s\n' "$section"
        if grep -q '^## ' CHANGELOG.md.new; then
            echo
            sed -n '/^## /,$p' CHANGELOG.md.new
        fi
    } >CHANGELOG.md
    rm CHANGELOG.md.new
fi

echo "$next"
