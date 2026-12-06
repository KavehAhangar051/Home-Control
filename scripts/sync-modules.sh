#!/usr/bin/env bash
set -Eeuo pipefail

: "${CHILD_REPOS_TOKEN:?CHILD_REPOS_TOKEN must grant Contents read/write access to all child repositories}"
: "${GITHUB_REPOSITORY:=KavehAhangar051/Home-Control}"

CHILD_AUTH_HEADER="$(printf 'x-access-token:%s' "$CHILD_REPOS_TOKEN" | base64 -w 0)"
# actions/checkout stores the current repository credential in local git config.
# Capture it before entering the temporary mobile-repository clone.
PARENT_AUTH_HEADER="$(git config --get http.https://github.com/.extraheader || true)"

child_git() {
  # Clear the checkout credential before supplying the cross-repository token.
  git -c http.https://github.com/.extraheader= \
    -c "http.https://github.com/.extraheader=AUTHORIZATION: basic ${CHILD_AUTH_HEADER}" "$@"
}

parent_git() {
  if [[ -z "${PARENT_AUTH_HEADER:-}" ]]; then
    echo "::error::The checkout credential for Home-Control is unavailable."
    return 1
  fi

  git -c "http.https://github.com/.extraheader=${PARENT_AUTH_HEADER}" "$@"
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
        if [[ -n "$conflict_paths" ]]; then
          echo "::error::Conflicts detected in ${prefix}; no side was selected automatically."
          printf '%s\\n' "$conflict_paths"
        else
          echo "::error::Subtree merge failed for ${prefix}; inspect the preceding Git output."
        fi
        git merge --abort >/dev/null 2>&1 || true
        return 1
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

sync_mobile_dashboard_to_parent() {
  local repository="KavehAhangar051/Home-Control-Mobile-Expo-React-Native"
  local mobile_url="https://github.com/${repository}.git"
  local mobile_sha mobile_dashboard_sha conflict_paths

  echo "::group::Import mobile Dashboard subtree into Home-Control/Dashboard"
  child_git fetch "$mobile_url" main
  mobile_sha="$(git rev-parse FETCH_HEAD)"

  # The very first mobile commit intentionally contains only apps/mobile/.
  # The central Dashboard subtree is seeded into that repository after this run.
  if ! git cat-file -e "${mobile_sha}:Dashboard" 2>/dev/null; then
    echo "[sync] Mobile repository has no Dashboard/ subtree yet; bootstrap will add it."
    echo "::endgroup::"
    return 0
  fi

  if ! mobile_dashboard_sha="$(git subtree split --prefix=Dashboard "$mobile_sha")"; then
    echo "::error::Could not split Dashboard/ from the mobile repository."
    return 1
  fi

  if git merge-base --is-ancestor "$mobile_dashboard_sha" HEAD; then
    echo "[sync] Mobile Dashboard commit is already represented in Home-Control."
    echo "::endgroup::"
    return 0
  fi

  if ! git subtree merge --prefix=Dashboard "$mobile_dashboard_sha" \
    -m "chore(sync): import Dashboard subtree from ${repository}"; then
    conflict_paths="$(git diff --name-only --diff-filter=U || true)"
    if [[ -n "$conflict_paths" ]]; then
      echo "::error::Conflicts importing the mobile Dashboard subtree; no side was selected automatically."
      printf '%s\\n' "$conflict_paths"
    else
      echo "::error::Could not merge the mobile Dashboard subtree."
    fi
    git merge --abort >/dev/null 2>&1 || true
    return 1
  fi

  push_parent_main
  echo "[sync] Mobile Dashboard changes are now represented in Home-Control/Dashboard."
  echo "::endgroup::"
}

sync_mobile_dashboard_from_parent() (
  local repository="KavehAhangar051/Home-Control-Mobile-Expo-React-Native"
  local mobile_url="https://github.com/${repository}.git"
  local parent_url="https://github.com/KavehAhangar051/Home-Control.git"
  local temp_dir attempt latest_mobile_sha parent_sha dashboard_split_sha previous_mobile_sha conflict_paths

  echo "::group::Update the mobile Dashboard mirror without touching apps/mobile/"
  temp_dir="$(mktemp -d)"
  trap 'rm -rf "$temp_dir"' EXIT

  child_git clone --quiet "$mobile_url" "$temp_dir/mobile"
  cd "$temp_dir/mobile"
  git config user.name "github-actions[bot]"
  git config user.email "41898282+github-actions[bot]@users.noreply.github.com"

  for attempt in 1 2 3 4; do
    child_git fetch "$mobile_url" main
    latest_mobile_sha="$(git rev-parse FETCH_HEAD)"

    if ! git merge-base --is-ancestor "$latest_mobile_sha" HEAD; then
      echo "[sync] Mobile main advanced while syncing; merging its latest commit (attempt ${attempt})."
      if ! git merge --no-edit "$latest_mobile_sha"; then
        echo "::error::Mobile main has conflicting changes. No files were overwritten."
        git merge --abort || true
        return 1
      fi
    fi

    parent_git fetch "$parent_url" main
    parent_sha="$(git rev-parse FETCH_HEAD)"

    if ! dashboard_split_sha="$(git subtree split --prefix=Dashboard "$parent_sha")"; then
      echo "::error::Could not split Dashboard/ from Home-Control/main."
      return 1
    fi

    if ! git cat-file -e HEAD:Dashboard 2>/dev/null; then
      echo "[sync] Bootstrapping Dashboard/ in the mobile repository."
      if ! git subtree add --prefix=Dashboard "$dashboard_split_sha" \
        -m "chore(sync): add Dashboard subtree to mobile prototype"; then
        echo "::error::Could not bootstrap Dashboard/ in the mobile repository."
        git merge --abort >/dev/null 2>&1 || true
        return 1
      fi
    elif ! git merge-base --is-ancestor "$dashboard_split_sha" HEAD; then
      echo "[sync] Merging the latest Home-Control Dashboard subtree into the mobile mirror."
      if ! git subtree merge --prefix=Dashboard "$dashboard_split_sha" \
        -m "chore(sync): update mobile Dashboard mirror from Home-Control"; then
        conflict_paths="$(git diff --name-only --diff-filter=U || true)"
        if [[ -n "$conflict_paths" ]]; then
          echo "::error::Conflicts updating mobile Dashboard/. Mobile-only files were not selected or overwritten."
          printf '%s\\n' "$conflict_paths"
        else
          echo "::error::Could not merge the Home-Control Dashboard subtree into mobile."
        fi
        git merge --abort >/dev/null 2>&1 || true
        return 1
      fi
    else
      echo "[sync] Mobile Dashboard mirror is already current."
    fi

    if child_git push "$mobile_url" HEAD:refs/heads/main; then
      echo "[sync] Mobile Dashboard mirror updated. apps/mobile/ was kept in the mobile repository."
      echo "::endgroup::"
      return 0
    fi

    previous_mobile_sha="$latest_mobile_sha"
    child_git fetch "$mobile_url" main
    latest_mobile_sha="$(git rev-parse FETCH_HEAD)"

    if [[ "$latest_mobile_sha" == "$previous_mobile_sha" ]]; then
      echo "::error::Push to ${repository}/main failed although its main branch did not advance."
      return 1
    fi

    echo "[sync] Mobile main advanced during push; retrying without force (attempt ${attempt}/4)."
  done

  echo "::error::Could not update the mobile Dashboard mirror after four safe attempts."
  return 1
)

# Preserve the existing parent <-> child subtree flow for the three original modules.
sync_module "Dashboard" "KavehAhangar051/Home-Control-Dashboard"
sync_module "Hardware" "KavehAhangar051/Home-Control-Hardwar-Codes"
sync_module "Database" "KavehAhangar051/Home-Control-DB"

# Reconcile the third Dashboard copy through the Dashboard path only.
# Re-run the canonical Dashboard sync after importing mobile changes so they
# reach Home-Control-Dashboard/main before the mobile mirror is updated.
sync_mobile_dashboard_to_parent
sync_module "Dashboard" "KavehAhangar051/Home-Control-Dashboard"
sync_mobile_dashboard_from_parent

echo "[sync] All original modules and all three Dashboard copies are synchronized."
