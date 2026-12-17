import type { ReactElement, ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";

// React's canary build has ViewTransition and the stable one the tests run
// on does not, so each test says which it is.
const holder = vi.hoisted(() => ({ vt: undefined as unknown }));
vi.mock("react", async (importOriginal) => {
  const real = await importOriginal<typeof import("react")>();
  return {
    ...real,
    get ViewTransition() {
      return holder.vt;
    },
  };
});

const { SharedPhoto } = await import("./shared-photo");
const { partPhotoName } = await import("./shared-photo-name");

afterEach(() => {
  holder.vt = undefined;
});

/** DESIGN.md, Movement: the part's photo grows into its page (round 9, 27). */
describe("SharedPhoto (round 9, 27)", () => {
  it("names the photo for the browser to carry from the card to the page, and moves on nothing else", () => {
    const Fake = ({ children }: { children?: ReactNode }) => <>{children}</>;
    holder.vt = Fake;
    const drawn = SharedPhoto({ name: partPhotoName("p1"), children: <span>photo</span> }) as ReactElement<Record<string, unknown>>;
    expect(drawn.type).toBe(Fake);
    expect(drawn.props).toMatchObject({ name: "part-photo-p1", share: "part-photo", default: "none" });
  });

  it("without view transitions, it is just the photo", () => {
    expect(renderToStaticMarkup(<SharedPhoto name="part-photo-p1"><span>photo</span></SharedPhoto>)).toBe("<span>photo</span>");
  });
});

describe("where a part's photo is shared (round 9, 27)", () => {
  const read = async (file: string) => (await import("node:fs")).readFileSync(`${process.cwd()}/${file}`, "utf8");

  it("Home's wall and the Marketplace's results share their cards' photos; the part page's first photo takes the same name", async () => {
    expect(await read("src/app/(product)/home/wall.tsx")).toMatch(/<PartCard[^>]*?\bshare\b/);
    expect(await read("src/features/marketplace/results.tsx")).toMatch(/<PartCard[^>]*?\bshare\b/);
    expect(await read("src/app/(discover)/listings/[id]/listing-photos.tsx")).toMatch(/<Gallery [^>]*share=\{partPhotoName\(partId\)\}/);
  });
});
