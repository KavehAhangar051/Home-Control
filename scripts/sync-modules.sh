#!/usr/bin/env bash
set -Eeuo pipefail

: "${CHILD_REPOS_TOKEN:?CHILD_REPOS_TOKEN must grant Contents read/write access to the three child repositories}"
: "${GITHUB_REPOSITORY:=KavehAhangar051/Home-Control}"

CHILD_AUTH_HEADER="$(printf 'x-access-token:%s' "$CHILD_REPOS_TOKEN" | base64 -w 0)"
child_git() {
  # Clear the checkout credential before supplying the cross-repository token.
  git -c http.https://github.com/.extraheader= \
    -c "http.https://github.com/.extraheader=AUTHORIZATION: basic ${CHILD_AUTH_HEADER}" "$@"
}

git config user.name "github-actions[bot]"
git config user.email "41898282+github-actions[bot]@users.noreply.github.com"

push_parent_main() {
  local attempt
  for attempt in 1 2 3 4 5; do
    git fetch origin main

    if ! git merge-base --is-ancestor origin/main HEAD; then
      echo "[sync] Parent main advanced; merging origin/main (attempt ${attempt})."
      if ! git merge --no-edit origin/main; then
        echo "::error::Parent main has conflicting changes. No branch was force-updated."
        git merge --abort || true
        return 1
      fi
    fi

    if git push origin HEAD:refs/heads/main; then
      return 0
    fi

    echo "[sync] Parent push was rejected; refreshing main before retry."
  done

  echo "::error::Could not update Home-Control/main after five safe attempts."
  return 1
}

sync_module() {
  local prefix="$1"
  local repository="$2"
  local child_url="https://github.com/${repository}.git"
  local attempt child_sha latest_child_sha split_sha conflict_paths

  echo "::group::Synchronize ${prefix} <-> ${repository}"

  for attempt in 1 2 3 4; do
    child_git fetch "$child_url" main
    child_sha="$(git rev-parse FETCH_HEAD)"

    if ! git merge-base --is-ancestor "$child_sha" HEAD; then
      echo "[sync] Merging child commit ${child_sha} into ${prefix}/."
      if ! git subtree merge --prefix="$prefix" "$child_sha" \
        -m "chore(sync): reconcile ${prefix} from ${repository}"; then
        conflict_paths="$(git diff --name-only --diff-filter=U || true)"
        if [[ -z "$conflict_paths" ]]; then
          echo "::error::Subtree merge failed for ${prefix} without resolvable conflict entries."
          git merge --abort >/dev/null 2>&1 || true
          return 1
        fi

        echo "[sync] Conflicts detected in ${prefix}:"
        printf '%s\n' "$conflict_paths"
        if ! node scripts/resolve-subtree-conflicts.mjs "$prefix"; then
          echo "::error::Automatic metadata reconciliation was unsafe; preserving both histories and aborting."
          git merge --abort >/dev/null 2>&1 || true
          return 1
        fi
        if ! git commit --no-edit; then
          echo "::error::Could not complete the subtree merge after conflict reconciliation."
          git merge --abort >/dev/null 2>&1 || true
          return 1
        fi
        echo "[sync] Completed a three-way metadata reconciliation for ${prefix}."
      fi
    else
      echo "[sync] Child commit ${child_sha} is already represented in parent history."
    fi

    push_parent_main

    split_sha="$(git subtree split --prefix="$prefix")"
    if child_git push "$child_url" "${split_sha}:refs/heads/main"; then
      echo "[sync] ${prefix} is synchronized at ${split_sha}."
      echo "::endgroup::"
      return 0
    fi

    # Retry only if the child branch actually advanced after our fetch.
    child_git fetch "$child_url" main
    latest_child_sha="$(git rev-parse FETCH_HEAD)"

    if [[ "$latest_child_sha" == "$child_sha" ]]; then
      echo "::error::Push to ${repository}/main failed although the child branch did not advance."
      return 1
    fi

    echo "[sync] Child main advanced concurrently; retrying with ${latest_child_sha} (attempt ${attempt}/4)."
  done

  echo "::error::Could not synchronize ${prefix} after four concurrent-update attempts."
  return 1
}

# Synchronize the three canonical parent <-> child module repositories.
sync_module "Dashboard" "KavehAhangar051/Home-Control-Dashboard"
sync_module "Hardware" "KavehAhangar051/Home-Control-Hardwar-Codes"
sync_module "Database" "KavehAhangar051/Home-Control-DB"

echo "[sync] Dashboard, Hardware, and Database modules are synchronized."
