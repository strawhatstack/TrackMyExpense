#!/bin/zsh
set -eu
cd -- "${0:A:h}"
export PATH="/opt/homebrew/opt/node@24/bin:/opt/homebrew/bin:/usr/local/bin:$PATH"
if ! command -v node >/dev/null; then
  echo "Install Node.js 24 with Homebrew before using TrackMyExpense."
  exit 1
fi
exec node scripts/launcher.mjs start
