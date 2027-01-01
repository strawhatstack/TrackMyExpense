#!/bin/zsh
set -eu
cd -- "${0:A:h}"
TME_NO_OPEN=1 ./TrackMyExpense.command

# Keep the loopback mapping separate from the user's regular Chrome profile.
exec /usr/bin/open -na 'Google Chrome' --args \
  "--user-data-dir=$HOME/Library/Application Support/TrackMyExpense/Local Chrome" \
  '--host-resolver-rules=MAP trackmyexpense.localhost:80 127.0.0.1:3000' \
  --no-first-run --no-default-browser-check --disable-sync --new-window \
  'http://trackmyexpense.localhost/'
