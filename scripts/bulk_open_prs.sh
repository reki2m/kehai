#!/usr/bin/env bash
# Open PRs for every origin/cursor/* branch that is ahead of main and has no PR.
# Requires a GitHub token with pull_requests:write (personal PAT / gh auth login).
# Usage:
#   ./scripts/bulk_open_prs.sh           # create
#   ./scripts/bulk_open_prs.sh --dry-run # list only
set -euo pipefail

REPO="${REPO:-reki2m/kehai}"
BASE="${BASE:-main}"
PREFIX="${PREFIX:-cursor/}"
DRY=0
if [[ "${1:-}" == "--dry-run" ]]; then DRY=1; fi

cd "$(git rev-parse --show-toplevel)"
git fetch origin "$BASE" --quiet

echo "Scanning ${PREFIX}* ahead of origin/${BASE} …"

created=0
skipped=0
while IFS= read -r ref; do
  branch="${ref#origin/}"
  [[ "$branch" == ${PREFIX}* ]] || continue
  ahead="$(git rev-list --count "origin/${BASE}..${ref}" 2>/dev/null || echo 0)"
  [[ "$ahead" != "0" ]] || continue

  existing="$(gh pr list --repo "$REPO" --head "$branch" --state all --json number,state --jq '.[0].number // empty')"
  if [[ -n "$existing" ]]; then
    echo "skip  #$existing  $branch  (${ahead} ahead)"
    skipped=$((skipped + 1))
    continue
  fi

  title="$(git log -1 --pretty=%s "$ref" | head -c 90)"
  body="$(cat <<EOF
## Summary
- Auto-opened for \`${branch}\` (${ahead} commit(s) ahead of \`${BASE}\`)
- Tip: \`git log --oneline origin/${BASE}..origin/${branch}\`

## Test plan
- [ ] Review diff vs \`${BASE}\`
- [ ] \`npm test\`
EOF
)"

  if [[ "$DRY" == "1" ]]; then
    echo "WOULD #$branch  — ${title}"
    echo "       https://github.com/${REPO}/compare/${BASE}...${branch}?expand=1"
    created=$((created + 1))
    continue
  fi

  if out="$(gh api "repos/${REPO}/pulls" \
      -f title="$title" \
      -f head="$branch" \
      -f base="$BASE" \
      -f body="$body" 2>&1)"; then
    url="$(printf '%s' "$out" | jq -r .html_url)"
    echo "opened $url"
    created=$((created + 1))
  else
    echo "FAIL   $branch"
    echo "$out" | head -5
    echo "manual https://github.com/${REPO}/compare/${BASE}...${branch}?expand=1"
  fi
done < <(git branch -r --format='%(refname:short)' | sort)

echo "done: open/would=${created} skip=${skipped}"
