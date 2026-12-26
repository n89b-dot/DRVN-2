// @vitest-environment jsdom
import { Activity, StrictMode, act, useEffect } from "react";
import { flushSync } from "react-dom";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { UploadImagesResult } from "@/lib/media-upload";

/**
 * R2-10: the queue's lifecycle — slots always come back, a rejection or a
 * throwing consumer fails one item and never freezes the rest, and a late
 * completion after unmount or a target change is ignored.
 */

type Deferred = {
  file: File;
  pathPrefix: string;
  resolve: (result: UploadImagesResult) => void;
  reject: (error: unknown) => void;
};
const calls: Deferred[] = [];

vi.mock("@/lib/media-upload", () => ({
  uploadImages: vi.fn(
    ({ files, pathPrefix }: { files: Iterable<File>; pathPrefix: string }) =>
      new Promise<UploadImagesResult>((resolve, reject) => {
        calls.push({ file: Array.from(files)[0], pathPrefix, resolve, reject });
      }),
  ),
}));
vi.mock("@/lib/media-staging", () => ({ deleteStagedIfUnconsumed: vi.fn(async () => {}) }));

const { useUploadQueue } = await import("./use-upload-queue");

type Queue = ReturnType<typeof useUploadQueue>;
type Props = { pathPrefix?: string; target?: string; inOrder?: boolean; onUploaded?: Parameters<typeof useUploadQueue>[0]["onUploaded"] };

let root: Root | null = null;
let latest: Queue;

function Harness({ pathPrefix = "user-1", target, inOrder, onUploaded, report }: Props & { report: (queue: Queue) => void }) {
  const queue = useUploadQueue({ bucket: "listing-images", pathPrefix, target, inOrder, onUploaded });
  // Committed state only — act() flushes this after every render.
  useEffect(() => {
    report(queue);
  });
  return null;
}

function render(props: Props = {}, strict = false) {
  const report = (queue: Queue) => {
    latest = queue;
  };
  const element = <Harness {...props} report={report} />;
  act(() => {
    if (!root) root = createRoot(document.createElement("div"));
    root.render(strict ? <StrictMode>{element}</StrictMode> : element);
  });
}

const file = (name: string) => new File(["x"], name, { type: "image/png" });
const ok = (call: Deferred, url = `https://cdn.test/${call.file.name}`): UploadImagesResult => ({
  uploaded: [{ url, path: call.file.name, file: call.file }],
  failed: [],
});
const statuses = () => latest.items.map((item) => `${item.name}:${item.status}`);

async function settle(fn: () => void) {
  await act(async () => {
    fn();
    // Let the job's await, its settle and the pump run.
    await Promise.resolve();
    await new Promise((resolve) => setTimeout(resolve, 0));
  });
}

beforeEach(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  calls.length = 0;
  let n = 0;
  URL.createObjectURL = vi.fn(() => `blob:preview-${++n}`);
  URL.revokeObjectURL = vi.fn();
});

afterEach(() => {
  act(() => root?.unmount());
  root = null;
  vi.restoreAllMocks();
});

describe("useUploadQueue", () => {
  it("dispatches one selected file exactly once, even under Strict Mode", () => {
    render({}, true);
    act(() => latest.addFiles([file("a.png")]));
    expect(calls).toHaveLength(1);
    expect(statuses()).toEqual(["a.png:uploading"]);
  });

  it("runs at most three uploads at a time and starts the next as one finishes", async () => {
    render();
    act(() => latest.addFiles(["a", "b", "c", "d", "e"].map((n) => file(`${n}.png`))));
    expect(calls.map((c) => c.file.name)).toEqual(["a.png", "b.png", "c.png"]);
    expect(statuses()).toEqual(["a.png:uploading", "b.png:uploading", "c.png:uploading", "d.png:queued", "e.png:queued"]);

    await settle(() => calls[0].resolve(ok(calls[0])));
    expect(calls).toHaveLength(4);
    expect(statuses().filter((s) => s.endsWith(":uploading"))).toHaveLength(3);
  });

  it("turns a rejected upload into a retryable failure and keeps the queue moving", async () => {
    render();
    act(() => latest.addFiles(["a", "b", "c", "d"].map((n) => file(`${n}.png`))));
    await settle(() => calls[0].reject(new Error("Network down")));

    expect(latest.items[0]).toMatchObject({ status: "failed", error: "Network down", retryable: true });
    // Its slot came back: d started.
    expect(calls.map((c) => c.file.name)).toEqual(["a.png", "b.png", "c.png", "d.png"]);

    // And the failure retries like any other.
    await settle(() => calls[1].resolve(ok(calls[1])));
    act(() => latest.retry(latest.items[0].id));
    expect(calls.at(-1)!.file.name).toBe("a.png");
    expect(latest.items[0].status).toBe("uploading");
  });

  it("fails the item, not the queue, when the consumer callback throws", async () => {
    const onUploaded = vi.fn(() => {
      throw new Error("editor gone");
    });
    vi.spyOn(console, "error").mockImplementation(() => {});
    render({ onUploaded });
    act(() => latest.addFiles(["a", "b", "c", "d"].map((n) => file(`${n}.png`))));
    await settle(() => calls[0].resolve(ok(calls[0])));

    expect(onUploaded).toHaveBeenCalledTimes(1);
    expect(latest.items[0]).toMatchObject({ status: "failed", retryable: true, url: undefined });
    expect(calls).toHaveLength(4);
    expect(latest.uploading).toBe(true);
  });

  it("delivers a normal completion to the consumer once", async () => {
    const onUploaded = vi.fn();
    render({ onUploaded });
    act(() => latest.addFiles([file("a.png")]));
    await settle(() => calls[0].resolve(ok(calls[0], "https://cdn.test/a")));
    expect(onUploaded).toHaveBeenCalledTimes(1);
    expect(onUploaded).toHaveBeenCalledWith({ id: latest.items[0].id, url: "https://cdn.test/a", path: "a.png" });
    expect(latest.items[0]).toMatchObject({ status: "done", url: "https://cdn.test/a" });
    expect(latest.uploading).toBe(false);
  });

  it("ignores a completion that lands after unmount", async () => {
    const onUploaded = vi.fn();
    render({ onUploaded });
    act(() => latest.addFiles([file("a.png")]));
    act(() => root!.unmount());
    root = null;
    await settle(() => calls[0].resolve(ok(calls[0])));
    expect(onUploaded).not.toHaveBeenCalled();
    expect(URL.revokeObjectURL).toHaveBeenCalledWith("blob:preview-1");
  });

  // Walk-through 9: the first photo on a new listing showed "Upload
  // interrupted", though the server had taken it. React had cleaned up the
  // queue's effect and run it again at once with its state kept (as Strict
  // Mode and Fast Refresh do), and that was read as an unmount.
  function harness(hidden: boolean, onUploaded: (item: { id: string; url: string }) => void) {
    return (
      <Activity mode={hidden ? "hidden" : "visible"}>
        <Harness onUploaded={onUploaded} report={(queue) => (latest = queue)} />
      </Activity>
    );
  }

  it("an effect cleaned up and run again at once keeps its uploads going", async () => {
    const onUploaded = vi.fn();
    act(() => {
      root = createRoot(document.createElement("div"));
      root.render(harness(false, onUploaded));
    });
    act(() => latest.addFiles([file("a.png")]));
    // Cleaned up and run again, with no time between (no timer runs).
    act(() => {
      flushSync(() => root!.render(harness(true, onUploaded)));
      flushSync(() => root!.render(harness(false, onUploaded)));
    });
    await settle(() => calls[0].resolve(ok(calls[0], "https://cdn.test/a")));
    expect(statuses()).toEqual(["a.png:done"]);
    expect(onUploaded).toHaveBeenCalledTimes(1);
    expect(URL.revokeObjectURL).not.toHaveBeenCalled();
  });

  it("an answer that lands between the clean-up and the run after it is delivered then", async () => {
    const onUploaded = vi.fn();
    act(() => {
      root = createRoot(document.createElement("div"));
      root.render(harness(false, onUploaded));
    });
    act(() => latest.addFiles([file("a.png")]));
    await act(async () => {
      flushSync(() => root!.render(harness(true, onUploaded)));
      calls[0].resolve(ok(calls[0], "https://cdn.test/a"));
      await Promise.resolve();
      await Promise.resolve();
      expect(onUploaded).not.toHaveBeenCalled();
      flushSync(() => root!.render(harness(false, onUploaded)));
    });
    expect(onUploaded).toHaveBeenCalledTimes(1);
    expect(statuses()).toEqual(["a.png:done"]);
  });

  it("hidden for longer is an unmount: what was uploading says so when shown again", async () => {
    const onUploaded = vi.fn();
    act(() => {
      root = createRoot(document.createElement("div"));
      root.render(harness(false, onUploaded));
    });
    act(() => latest.addFiles([file("a.png")]));
    await act(async () => {
      root!.render(harness(true, onUploaded));
      await new Promise((resolve) => setTimeout(resolve, 0));
    });
    await settle(() => calls[0].resolve(ok(calls[0])));
    act(() => root!.render(harness(false, onUploaded)));
    expect(onUploaded).not.toHaveBeenCalled();
    expect(latest.items[0]).toMatchObject({ status: "failed", error: "Upload interrupted — try again." });
  });

  it("ignores a completion from the previous target and starts the new one clean", async () => {
    const onUploaded = vi.fn();
    render({ onUploaded, target: "draft-1" });
    act(() => latest.addFiles(["a", "b", "c", "d"].map((n) => file(`${n}.png`))));
    expect(calls).toHaveLength(3);

    render({ onUploaded, target: "draft-2" });
    expect(latest.items).toEqual([]);

    // The old draft's uploads finish late: nothing attaches, nothing pumps.
    await settle(() => calls.slice(0, 3).forEach((c) => c.resolve(ok(c))));
    expect(onUploaded).not.toHaveBeenCalled();
    expect(calls).toHaveLength(3);
    expect(latest.items).toEqual([]);

    // The new target has all three slots.
    act(() => latest.addFiles(["x", "y", "z"].map((n) => file(`${n}.png`))));
    expect(calls).toHaveLength(6);
    await settle(() => calls[3].resolve(ok(calls[3], "https://cdn.test/x")));
    expect(onUploaded).toHaveBeenCalledTimes(1);
    expect(onUploaded).toHaveBeenCalledWith(expect.objectContaining({ url: "https://cdn.test/x" }));
  });

  it("treats a new pathPrefix as a new target", async () => {
    const onUploaded = vi.fn();
    render({ onUploaded, pathPrefix: "user-1/car-1" });
    act(() => latest.addFiles([file("a.png")]));
    render({ onUploaded, pathPrefix: "user-1/car-2" });
    await settle(() => calls[0].resolve(ok(calls[0])));
    expect(onUploaded).not.toHaveBeenCalled();

    act(() => latest.addFiles([file("b.png")]));
    expect(calls[1].pathPrefix).toBe("user-1/car-2");
  });

  it("frees the slot of an item removed mid-upload without reporting it", async () => {
    const onUploaded = vi.fn();
    render({ onUploaded });
    act(() => latest.addFiles(["a", "b", "c", "d"].map((n) => file(`${n}.png`))));
    act(() => latest.remove(latest.items[0].id));
    await settle(() => calls[0].resolve(ok(calls[0])));
    expect(onUploaded).not.toHaveBeenCalled();
    expect(calls).toHaveLength(4);
  });
});

describe("a consumer that saves each photo as it lands (a car's gallery)", () => {
  it("keeps the photo uploading until it is saved, then marks it done", async () => {
    let saved!: () => void;
    const onUploaded = vi.fn(() => new Promise<void>((resolve) => (saved = resolve)));
    render({ onUploaded });
    act(() => latest.addFiles([file("a.png")]));
    await settle(() => calls[0].resolve(ok(calls[0])));
    // Up, but not saved yet: still on its way as far as the person can see.
    expect(statuses()).toEqual(["a.png:uploading"]);
    expect(latest.uploading).toBe(true);
    await settle(() => saved());
    expect(latest.items[0]).toMatchObject({ status: "done", url: "https://cdn.test/a.png" });
    expect(latest.uploading).toBe(false);
  });

  it("a refusal is that photo's own failure, in the consumer's words", async () => {
    const onUploaded = vi.fn(async () => ({ error: "Couldn't save the gallery change." }));
    render({ onUploaded });
    act(() => latest.addFiles([file("a.png"), file("b.png")]));
    await settle(() => calls[0].resolve(ok(calls[0])));
    expect(latest.items[0]).toMatchObject({ status: "failed", error: "Couldn't save the gallery change.", retryable: true });
    // The other photo is untouched.
    expect(latest.items[1].status).toBe("uploading");
  });

  it("Retry hands the same upload over again: the bytes are not sent twice", async () => {
    const answers: (void | { error: string })[] = [{ error: "The save wasn't confirmed." }, undefined];
    const onUploaded = vi.fn(async () => answers.shift());
    render({ onUploaded });
    act(() => latest.addFiles([file("a.png")]));
    await settle(() => calls[0].resolve(ok(calls[0], "https://cdn.test/first")));
    expect(latest.items[0].status).toBe("failed");

    await settle(() => latest.retry(latest.items[0].id));
    expect(calls).toHaveLength(1);
    expect(onUploaded).toHaveBeenCalledTimes(2);
    expect(onUploaded).toHaveBeenLastCalledWith(expect.objectContaining({ url: "https://cdn.test/first" }));
    expect(latest.items[0]).toMatchObject({ status: "done", url: "https://cdn.test/first" });
  });

  it("a photo that failed to upload is sent again on Retry", async () => {
    render({ onUploaded: vi.fn(async () => {}) });
    act(() => latest.addFiles([file("a.png")]));
    await settle(() => calls[0].resolve({ uploaded: [], failed: [{ file: calls[0].file, reason: "a.png failed to upload.", retryable: true }] }));
    expect(latest.items[0]).toMatchObject({ status: "failed", error: "a.png failed to upload." });
    act(() => latest.retry(latest.items[0].id));
    expect(calls).toHaveLength(2);
  });

  it("in order, photos are sent one at a time and handed over in the order chosen", async () => {
    const landed: string[] = [];
    const onUploaded = vi.fn(async ({ url }: { url: string }) => {
      landed.push(url);
    });
    render({ onUploaded, inOrder: true });
    act(() => latest.addFiles(["a", "b", "c"].map((n) => file(`${n}.png`))));
    // All three show at once; only the first is being sent.
    expect(statuses()).toEqual(["a.png:uploading", "b.png:queued", "c.png:queued"]);
    expect(calls).toHaveLength(1);
    await settle(() => calls[0].resolve(ok(calls[0])));
    expect(calls).toHaveLength(2);
    await settle(() => calls[1].resolve(ok(calls[1])));
    await settle(() => calls[2].resolve(ok(calls[2])));
    expect(landed).toEqual(["https://cdn.test/a.png", "https://cdn.test/b.png", "https://cdn.test/c.png"]);
  });

  it("gives the slot back only once the photo is saved", async () => {
    let saved!: () => void;
    const onUploaded = vi.fn(() => new Promise<void>((resolve) => (saved = resolve)));
    render({ onUploaded });
    act(() => latest.addFiles(["a", "b", "c", "d"].map((n) => file(`${n}.png`))));
    await settle(() => calls[0].resolve(ok(calls[0])));
    // a is still being saved: its slot is held, d has not started.
    expect(calls).toHaveLength(3);
    await settle(() => saved());
    expect(calls).toHaveLength(4);
  });
});
