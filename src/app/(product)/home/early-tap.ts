/**
 * A tap on one of Home's choices before its script is ready opens the link,
 * as any page does. If the script comes alive while that page is still on
 * its way and the member taps again, the first tap's page would land over
 * the second (seen in WebKit, Chromium and Firefox: a page on its way is not
 * stopped by a change of address made by script). So Home notes the early
 * tap, and a choice made after it is asked for as a page too, which takes
 * the place of the one on its way: the last tap wins.
 *
 * The note is made by a small script in Home's own page, the only thing
 * that runs that early. It looks at taps on Home's own links and sets a flag.
 */
type EarlyTap = { tapped: boolean; stop: () => void };
const held = () => (window as unknown as { drvnEarlyTap?: EarlyTap }).drvnEarlyTap;

export const EARLY_TAP_SCRIPT = `(function(){var n={tapped:false,stop:function(){removeEventListener("click",t)}};function t(e){if(!e.defaultPrevented&&!e.button&&!e.metaKey&&!e.ctrlKey&&!e.shiftKey&&!e.altKey&&e.target.closest('main a[href="/home"],main a[href^="/home?"]'))n.tapped=true}addEventListener("click",t);window.drvnEarlyTap=n})();`;

/** Whether a page asked for by an early tap may still be on its way. */
export function earlyTapOut(): boolean {
  return held()?.tapped === true;
}

/** Home answers its own taps from here on: nothing more to note. A page
 *  brought back whole by Back has nothing on its way. */
export function homeIsLive(): () => void {
  held()?.stop();
  const back = (event: PageTransitionEvent) => {
    const note = held();
    if (event.persisted && note) note.tapped = false;
  };
  window.addEventListener("pageshow", back);
  return () => window.removeEventListener("pageshow", back);
}
