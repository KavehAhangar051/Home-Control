#!/usr/bin/env bash
set -euo pipefail

# Persistent wrapper & offline-resilient auto-bootstrapper for fast-anything (EL4CTEO/fast-anything)
# Stores the prebuilt native binary inside <repo>/.agent-state/fast-anything/bin/fast-anything
# so container resets never lose the CLI tool and never bloat the workspace package.json.

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
FA_STATE_ROOT="$ROOT_DIR/.agent-state/fast-anything"
FA_CACHE_BIN="$FA_STATE_ROOT/bin/fast-anything"
FA_VERSION="${FAST_ANYTHING_VERSION:-1.5.0}"
FA_BIN=""

detect_platform_pkg() {
  local os arch
  case "$(uname -s)" in
    Linux) os="linux" ;;
    Darwin) os="darwin" ;;
    *)
      echo "[fast-anything] Unsupported OS: $(uname -s)" >&2
      return 1
      ;;
  esac
  case "$(uname -m)" in
    x86_64|amd64) arch="x64" ;;
    arm64|aarch64) arch="arm64" ;;
    *)
      echo "[fast-anything] Unsupported architecture: $(uname -m)" >&2
      return 1
      ;;
  esac
  printf "@el4cteo/fast-anything-%s-%s" "$os" "$arch"
}

link_bin() {
  mkdir -p "$HOME/.local/bin"
  if [ -x "$FA_CACHE_BIN" ]; then
    ln -sf "$FA_CACHE_BIN" "$HOME/.local/bin/fast-anything" 2>/dev/null || true
    ln -sf "$FA_CACHE_BIN" /usr/local/bin/fast-anything 2>/dev/null || true
    FA_BIN="$FA_CACHE_BIN"
  fi
}

ensure_installed() {
  mkdir -p "$FA_STATE_ROOT/bin"

  # Capture an existing system binary into the persistent workspace vault if present
  if [ ! -x "$FA_CACHE_BIN" ]; then
    for cand in "$HOME/.local/bin/fast-anything" /usr/local/bin/fast-anything; do
      if [ -x "$cand" ] && [ ! -L "$cand" ]; then
        cp -f "$cand" "$FA_CACHE_BIN"
        chmod +x "$FA_CACHE_BIN"
        break
      fi
    done
  fi

  if [ ! -x "$FA_CACHE_BIN" ]; then
    local pkg tmp_dir extracted_bin
    pkg="$(detect_platform_pkg)"
    tmp_dir="$(mktemp -d "${TMPDIR:-/tmp}/fast-anything-install.XXXXXX")"
    trap 'rm -rf "$tmp_dir"' RETURN

    echo "[fast-anything] Installing ${pkg}@${FA_VERSION}..." >&2
    if command -v npm >/dev/null 2>&1; then
      (cd "$tmp_dir" && npm pack "${pkg}@${FA_VERSION}" --silent >/dev/null)
      tar -xzf "$tmp_dir"/*.tgz -C "$tmp_dir"
      extracted_bin="$tmp_dir/package/bin/fast-anything"
    else
      echo "[fast-anything] npm is required to download ${pkg}@${FA_VERSION}." >&2
      return 1
    fi

    if [ ! -f "$extracted_bin" ]; then
      echo "[fast-anything] Expected binary not found in ${pkg}@${FA_VERSION} archive." >&2
      return 1
    fi

    mv -f "$extracted_bin" "$FA_CACHE_BIN"
    chmod +x "$FA_CACHE_BIN"
    rm -rf "$tmp_dir"
    trap - RETURN
  fi

  link_bin

  if [ -z "$FA_BIN" ] && command -v fast-anything >/dev/null 2>&1; then
    FA_BIN="$(command -v fast-anything)"
  fi
}

ensure_installed

if [ "$#" -eq 0 ]; then
  exec "$FA_BIN" --help
elif [ "$1" = "ensure" ]; then
  exit 0
elif [ "$1" = "setup" ]; then
  link_bin
  exec "$FA_BIN" doctor
else
  exec "$FA_BIN" "$@"
fi
