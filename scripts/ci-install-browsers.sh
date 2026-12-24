#!/usr/bin/env bash
# Installs the browsers a CI job needs, with a time limit and two more tries.
#
#   scripts/ci-install-browsers.sh chromium webkit
#
# `npx playwright install --with-deps` has no time limit of its own. On
# GitHub's runners it sometimes stalls (three times in one afternoon in
# December 2026, and again on 24 December), and a stalled install ran to the
# job's 35-minute limit and failed the whole run for nothing the change did.
# An install that works takes under a minute and a half, so one that has taken
# four is stopped and tried again.
set -u

limit="${BROWSER_INSTALL_SECONDS:-240}"
tries="${BROWSER_INSTALL_TRIES:-3}"

attempt=1
while [ "$attempt" -le "$tries" ]; do
  # GNU timeout signals the whole process group, so the package manager the
  # install started is stopped with it; 124 is its "ran out of time".
  timeout --kill-after=15 "$limit" npx playwright install --with-deps "$@"
  code=$?
  if [ "$code" -eq 0 ]; then
    exit 0
  fi
  echo "::warning title=Browser install::attempt $attempt of $tries ended with exit code $code (124 means it ran past ${limit}s)"
  # An install stopped part-way can leave the package manager half configured,
  # which would fail the next try before it began.
  if [ "$attempt" -lt "$tries" ] && [ -n "${GITHUB_ACTIONS:-}" ]; then
    sudo dpkg --configure -a || true
  fi
  attempt=$((attempt + 1))
done

echo "::error title=Browser install::the browsers ($*) did not install in $tries tries"
exit 1
