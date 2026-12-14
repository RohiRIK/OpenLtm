#!/usr/bin/env bash
# Verify the selected stable release before any publishing job runs.
set -euo pipefail

ref=${1:-}
if [[ ! "$ref" =~ ^refs/tags/v(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)$ ]]; then
  echo "::error::Select a stable vMAJOR.MINOR.PATCH tag; branches and prereleases do not publish here." >&2
  exit 1
fi

tag_commit=$(git rev-parse --verify "$ref^{commit}")
head_commit=$(git rev-parse --verify 'HEAD^{commit}')
if [[ "$head_commit" != "$tag_commit" ]]; then
  echo "::error::The checkout does not match the selected release tag." >&2
  exit 1
fi

main_commit=$(git rev-parse --verify 'refs/remotes/origin/main^{commit}')
if ! git merge-base --is-ancestor "$tag_commit" "$main_commit"; then
  echo "::error::The release tag must point to a commit on main." >&2
  exit 1
fi

version=$(node -p "require('./package.json').version")
if [[ "$ref" != "refs/tags/v$version" ]]; then
  echo "::error::The release tag does not match package.json." >&2
  exit 1
fi

echo "Verified stable release $ref on main."
