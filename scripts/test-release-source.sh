#!/usr/bin/env bash
set -euo pipefail
guard="$(cd "$(dirname "$0")" && pwd)/verify-release-source.sh"
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
cd "$tmp"
git init -q --initial-branch=main
git config user.name 'Release fixture'
git config user.email 'fixture@example.invalid'
printf '%s\n' '{"version":"2.24.3"}' > package.json
git add package.json
git commit -qm 'stable release'
git update-ref refs/remotes/origin/main HEAD
git tag -a v2.24.3 -m stable
git tag v2.24.4
git tag v2.24.3-beta.1
git switch -qc dev
git commit -qm 'development work' --allow-empty
git tag v2.24.5

expect_failure() {
  local ref=$1 message=$2 output
  if output=$(bash "$guard" "$ref" 2>&1) || [[ "$output" != *"$message"* ]]; then
    printf '%s\n' "Expected $ref to fail with $message; got: $output" >&2
    exit 1
  fi
}

expect_failure refs/heads/dev 'Select a stable'
expect_failure refs/tags/v2.24.5 'on main'
expect_failure refs/tags/v2.24.3 'checkout does not match'
git switch -q main
bash "$guard" refs/tags/v2.24.3
expect_failure refs/tags/v2.24.4 'does not match package.json'
expect_failure refs/tags/v2.24.3-beta.1 'Select a stable'
echo 'All six release-source cases passed.'
