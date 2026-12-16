"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";

import { OLD_HASHES } from "./settings-keys";

/** Links and bookmarks from before 7.2 (/settings#signals, #danger…) open
 *  the one thing they named, now at its own address. */
export function SettingsOldHash() {
  const router = useRouter();
  useEffect(() => {
    const to = OLD_HASHES[window.location.hash.slice(1)];
    if (to) router.replace(to);
  }, [router]);
  return null;
}

/** At desktop widths the list scrolls on its own beside the open pane; a
 *  setting low in it (Delete your account) is scrolled to, so its grey row
 *  shows which one is open. */
export function ShowOpenSetting() {
  useEffect(() => {
    const row = document.querySelector<HTMLElement>(".settingrow.is-on");
    const list = row?.closest<HTMLElement>(".splitinbox__list");
    if (!row || !list || list.scrollHeight <= list.clientHeight) return;
    const top = row.offsetTop - list.offsetTop;
    if (top + row.offsetHeight > list.scrollTop + list.clientHeight) list.scrollTop = top - list.clientHeight / 2;
  }, []);
  return null;
}
