#!/usr/bin/env bash
# Installs the browsers a CI job needs, with a time limit and two more tries.
#
#   scripts/ci-install-browsers.sh chromium webkit
#
# `npx playwright install --with-deps` has no time limit of its own. Most of
# its time is the operating system's packages, and GitHub's package mirror is
# sometimes very slow or stops (several times in December 2026): an install
# that takes under a minute and a half on a good day then ran to the job's
# 35-minute limit and failed the whole run for nothing the change did.
#
# So an attempt is stopped at five minutes and tried again. The package
# manager runs as root and outlives the stop, holding its lock, so the next
# try is made only after it has been ended and its half-done work settled
# (the first version of this script did not, and both further tries failed in
# two seconds on the lock). What it had already fetched is kept, so a second
# try goes on from where the first stopped.
set -u

limit="${BROWSER_INSTALL_SECONDS:-300}"
tries="${BROWSER_INSTALL_TRIES:-3}"

# Ends a package install left running by a stopped attempt, waits for it to
# be gone, and settles what it left half done. Only on a CI runner.
clear_package_manager() {
  [ -n "${GITHUB_ACTIONS:-}" ] || return 0
  sudo pkill -TERM -x apt-get || true
  local waited=0
  while [ "$waited" -lt 20 ] && { pgrep -x apt-get >/dev/null || pgrep -x dpkg >/dev/null; }; do
    # Asked first, so it lets go of its lock itself; then made to.
    if [ "$waited" -eq 10 ]; then
      sudo pkill -KILL -x apt-get || true
      sudo pkill -KILL -x dpkg || true
    fi
    sleep 1
    waited=$((waited + 1))
  done
  sudo dpkg --configure -a || true
}

# On a runner, a download that sends nothing for 30 seconds is dropped and
# asked for again by the package manager itself, up to three times.
if [ -n "${GITHUB_ACTIONS:-}" ]; then
  printf 'Acquire::Retries "3";\nAcquire::http::Timeout "30";\nAcquire::https::Timeout "30";\n' | sudo tee /etc/apt/apt.conf.d/80-drvn-ci >/dev/null || true
fi

attempt=1
while [ "$attempt" -le "$tries" ]; do
  # GNU timeout signals the whole process group; 124 is its "ran out of time".
  timeout --kill-after=15 "$limit" npx playwright install --with-deps "$@"
  code=$?
  if [ "$code" -eq 0 ]; then
    exit 0
  fi
  echo "::warning title=Browser install::attempt $attempt of $tries ended with exit code $code (124 means it ran past ${limit}s)"
  if [ "$attempt" -lt "$tries" ]; then
    clear_package_manager
  fi
  attempt=$((attempt + 1))
done

echo "::error title=Browser install::the browsers ($*) did not install in $tries tries"
exit 1
