#!/usr/bin/env bash
# Adds mommy to every coding agent it finds on this computer. Safe to run again: it updates.
set -euo pipefail

REPO=orbulant/mommy
HOME_DIR="${MOMMY_HOME:-$HOME/.mommy}"
MIN_NODE=20

say() { printf '\033[1m%s\033[0m\n' "$1"; }
fail() { printf 'mommy: %s\n' "$1" >&2; exit 1; }
have() { command -v "$1" >/dev/null 2>&1; }

check_dependencies() {
  have git || fail "git is missing. Install it from https://git-scm.com and run this again."
  have node || fail "Node.js is missing. Install version $MIN_NODE or newer from https://nodejs.org and run this again."
  local major
  major=$(node -p 'process.versions.node.split(".")[0]')
  ((major >= MIN_NODE)) || fail "Node.js $MIN_NODE or newer is needed. You have $(node -v)."
}

install_claude_code() {
  say "Claude Code"
  if [[ "$(claude plugin list 2>/dev/null)" == *mommy@mommy* ]]; then
    claude plugin marketplace update mommy
    claude plugin update mommy@mommy
  else
    claude plugin marketplace add "$REPO"
    claude plugin install mommy@mommy
  fi
}

# Other agents run the server from one shared copy.
download() {
  if [[ -d "$HOME_DIR/.git" ]]; then
    git -C "$HOME_DIR" pull --quiet --ff-only
  else
    git clone --quiet --depth 1 "https://github.com/$REPO.git" "$HOME_DIR"
  fi
}

install_mcp() { # name, command, then any options for `mcp add`
  local name=$1 command=$2
  shift 2
  say "$name"
  if [[ "$("$command" mcp list 2>&1)" == *mommy* ]]; then
    echo "Already added."
  elif [[ "$command" == gemini ]]; then
    gemini mcp add "$@" mommy node "$HOME_DIR/dist/server.mjs"
  else
    "$command" mcp add mommy -- node "$HOME_DIR/dist/server.mjs"
  fi
}

install_history() {
  [[ "${MOMMY_HISTORY:-1}" == 0 ]] && return
  say "MemPalace, to remember your choices"
  if have mempalace-mcp; then
    echo "Already installed."
  elif have uv; then
    echo "Downloading about 350 MB. Set MOMMY_HISTORY=0 to skip this."
    uv tool install --quiet "mempalace>=3.12,<4" || echo "MemPalace could not be installed. mommy works without it, but won't remember your choices."
  else
    echo "Not installed: this needs uv, from https://docs.astral.sh/uv/. mommy works without it, but won't remember your choices."
  fi
}

print_config() {
  say "Any other agent"
  cat <<JSON
Add this to its MCP settings:

{ "mcpServers": { "mommy": { "command": "node", "args": ["$HOME_DIR/dist/server.mjs"] } } }
JSON
}

main() {
  check_dependencies
  if have claude; then install_claude_code; fi
  download
  if have codex; then install_mcp "Codex" codex; fi
  if have gemini; then install_mcp "Gemini CLI" gemini -s user; fi
  if have copilot; then install_mcp "GitHub Copilot CLI" copilot; fi
  install_history
  print_config
  say "Done. Restart your agent, then ask it: \"use mommy to help me choose\"."
}

main
