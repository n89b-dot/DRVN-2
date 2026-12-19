// @vitest-environment jsdom
import { afterEach, describe, expect, it } from "vitest";

import { sessionMark } from "./session-mark";

const NAMES = ["sb-ref-auth-token.0", "sb-ref-auth-token.1", "sb-ref-auth-token-code-verifier", "ls-theme"];
const set = (name: string, value: string) => void (document.cookie = `${name}=${value}; path=/`);
afterEach(() => {
  for (const name of NAMES) document.cookie = `${name}=; path=/; max-age=0`;
});

describe("the session this browser holds (Home's read ahead)", () => {
  it("is the same while its cookies are, whatever else is set, and another when any part of it changes", () => {
    expect(sessionMark()).toBeNull();
    set(NAMES[0], "a");
    set(NAMES[1], "b");
    const first = sessionMark();
    expect(first).not.toBeNull();
    set(NAMES[3], "night");
    set(NAMES[2], "x");
    expect(sessionMark()).toBe(first);
    set(NAMES[1], "c");
    expect(sessionMark()).not.toBe(first);
  });

  it("is none when the session's cookies are emptied, as a sign-out may leave them", () => {
    set(NAMES[0], "");
    expect(sessionMark()).toBeNull();
  });
});
