// Plan 2 item A0b: the browser suite split into parts that CI runs side by
// side. e2e/parts.json says which spec file each part runs; this turns one
// part into Playwright projects. With E2E_PART unset the suite is whole, as it
// is on a developer's machine.
import manifest from "./parts.json";

/** What a pull request leaves out of the suite, and how often it tries a failed test again (e2e/parts.json, "pullRequest"). */
export type PullRequestLane = { retries: number; withoutProjects: string[]; withoutTitles: string };
export type PartManifest = { operationsPart: string; parts: Record<string, Record<string, string[]>>; pullRequest?: PullRequestLane };
export type Lane = "release" | "pull-request";

export const PARTS: PartManifest = manifest;
export const PART_NAMES: string[] = Object.keys(manifest.parts);

/** The projects one part runs, each with the files it runs there. Throws on a part that does not exist. */
export function partProjects(part: string, parts: PartManifest = PARTS): { name: string; files: string[] }[] {
  const projects = parts.parts[part];
  if (!projects) throw new Error(`E2E_PART must be one of ${Object.keys(parts.parts).join(", ")}, got "${part}".`);
  return Object.entries(projects).map(([name, files]) => ({ name, files }));
}

/**
 * The lane a run is in: E2E_LANE, or the release lane when it is unset, as it
 * is on a developer's machine. CI sets "pull-request" on a pull request. Any
 * other value is an error, never a guess.
 */
export function laneOf(value: string | undefined = process.env.E2E_LANE): Lane {
  const lane = value?.trim() || "release";
  if (lane !== "release" && lane !== "pull-request") throw new Error(`E2E_LANE must be "release" or "pull-request", got "${value}".`);
  return lane;
}

/**
 * What a lane changes in the Playwright config. The release lane changes
 * nothing: every project, every test, no second try. The pull-request lane
 * drops the projects the manifest names, leaves out the tests whose file name
 * or titles match its pattern, and tries a failed test again.
 */
export function laneRules(lane: Lane, parts: PartManifest = PARTS): { runsProject: (name: string) => boolean; grepInvert: RegExp | undefined; retries: number } {
  const rules = lane === "pull-request" ? parts.pullRequest : undefined;
  if (lane === "pull-request" && !rules) throw new Error('e2e/parts.json has no "pullRequest": the pull-request lane has nothing to go by.');
  return {
    runsProject: (name) => !rules?.withoutProjects.includes(name),
    grepInvert: rules ? new RegExp(rules.withoutTitles, "i") : undefined,
    retries: rules?.retries ?? 0,
  };
}
