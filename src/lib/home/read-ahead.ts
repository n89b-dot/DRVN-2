import "server-only";

/**
 * Whether Home reads ahead the walls its band offers (docs/plans/
 * 2026-12-home-narrows-in-place.md). Off unless the environment says
 * HOME_READ_AHEAD=on: then the page asks for them once it is idle
 * (src/app/api/home/wall), and a tap shows their cards at once. Off, the
 * route is not there and a tap waits for the server as before.
 */
export function homeReadsAhead(): boolean {
  return process.env.HOME_READ_AHEAD === "on";
}
