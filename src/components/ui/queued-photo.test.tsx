// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { QueuedPhotoFailures, QueuedPhotoTile, type QueuedPhoto } from "./queued-photo";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let host: HTMLDivElement;
let root: Root;
beforeEach(() => {
  host = document.createElement("div");
  document.body.appendChild(host);
  root = createRoot(host);
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
});

const photo = (over: Partial<QueuedPhoto>): QueuedPhoto => ({ id: "a", previewUrl: "blob:preview-a", status: "uploading", ...over });

describe("a chosen photo, while it uploads", () => {
  it("shows its own preview at once, with where it is", () => {
    act(() => root.render(<QueuedPhotoTile photo={photo({ status: "queued" })} />));
    expect(host.querySelector(".thumb img")!.getAttribute("src")).toBe("blob:preview-a");
    expect(host.querySelector(".thumb__tag")!.textContent).toBe("Uploading…");
    act(() => root.render(<QueuedPhotoTile photo={photo({ status: "failed" })} />));
    expect(host.querySelector(".thumb__tag")!.textContent).toBe("Failed");
  });
});

describe("the photos that failed", () => {
  it("says why for each, with Retry only where trying again can work", () => {
    const onRetry = vi.fn();
    const onRemove = vi.fn();
    act(() =>
      root.render(
        <QueuedPhotoFailures
          photos={[
            photo({ id: "a", status: "failed", error: "wheel.jpg failed to upload.", retryable: true }),
            photo({ id: "b", status: "failed", error: "Photos only — notes.txt isn't an image.", retryable: false }),
            photo({ id: "c", status: "uploading" }),
          ]}
          onRetry={onRetry}
          onRemove={onRemove}
        />,
      ),
    );
    const lines = [...host.querySelectorAll<HTMLElement>('[role="alert"]')];
    expect(lines.map((line) => line.querySelector("span")!.textContent)).toEqual(["wheel.jpg failed to upload.", "Photos only — notes.txt isn't an image."]);
    expect([...lines[0].querySelectorAll("button")].map((b) => b.textContent)).toEqual(["Retry", "Remove"]);
    expect([...lines[1].querySelectorAll("button")].map((b) => b.textContent)).toEqual(["Remove"]);

    act(() => lines[0].querySelector("button")!.click());
    expect(onRetry).toHaveBeenCalledWith("a");
    act(() => lines[1].querySelector("button")!.click());
    expect(onRemove).toHaveBeenCalledWith("b");
  });

  it("draws nothing when no photo has failed", () => {
    act(() => root.render(<QueuedPhotoFailures photos={[photo({})]} onRetry={() => {}} onRemove={() => {}} />));
    expect(host.innerHTML).toBe("");
  });
});
