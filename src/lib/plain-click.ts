type Click = { button: number; metaKey: boolean; ctrlKey: boolean; shiftKey: boolean; altKey: boolean };

/** A click with the main button and no key held (Enter on a link is one):
 *  the browser opens the link here, not in a new tab. */
export function isPlainClick(event: Click): boolean {
  return event.button === 0 && !event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey;
}

/**
 * A link the page answers itself: a plain click runs `answer` in place of
 * the navigation. Any other click (a new tab, a new window) is the
 * browser's, and so is every click before the page's script is ready.
 */
export function inPlace(answer: () => void) {
  return (event: Click & { preventDefault: () => void }) => {
    if (!isPlainClick(event)) return;
    event.preventDefault();
    answer();
  };
}
