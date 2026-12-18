import { use, useEffect, useState } from "react";

/**
 * Next's router for Home's tests, as it behaves: a push or a replace made
 * in a transition keeps it open until the new page is drawn, or until the
 * navigation ends without it (`finish`). <Navigating /> holds it open by
 * suspending, as the router's own state does.
 */
export const navigation = {
  calls: [] as Array<{ mode: "push" | "replace"; href: string }>,
  /** The last navigation ends, with no new page. */
  finish: () => {},
  hold: null as ((wait: Promise<void>) => void) | null,
};

function navigate(mode: "push" | "replace", href: string) {
  navigation.calls.push({ mode, href });
  let done = () => {};
  const wait = new Promise<void>((resolve) => (done = resolve));
  navigation.finish = done;
  navigation.hold?.(wait);
}

export const router = {
  push: (href: string) => navigate("push", href),
  replace: (href: string) => navigate("replace", href),
  refresh: () => {},
};

export function resetNavigation() {
  navigation.calls.length = 0;
  navigation.finish = () => {};
}

export function Navigating() {
  const [wait, setWait] = useState<Promise<void> | null>(null);
  useEffect(() => {
    navigation.hold = setWait;
    return () => {
      navigation.hold = null;
    };
  }, []);
  if (wait) use(wait);
  return null;
}
