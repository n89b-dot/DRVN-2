// @vitest-environment jsdom
import { act, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/**
 * One profile form: the dialog on the Profile page and the pane in Settings
 * draw the same fields in the same order, and send the same post.
 */

const mocks = vi.hoisted(() => ({ save: vi.fn(), upload: vi.fn() }));

vi.mock("@/app/(product)/garage/actions", () => ({ updateProfile: mocks.save }));
vi.mock("@/lib/media-upload", () => ({ uploadImages: mocks.upload }));
vi.mock("next/navigation", () => ({ unstable_rethrow: () => {} }));
// The dialog's note fades out; here it leaves at once.
vi.mock("motion/react", async (original) => ({
  ...(await original<typeof import("motion/react")>()),
  AnimatePresence: ({ children }: { children: ReactNode }) => <>{children}</>,
}));

const { ProfileForm } = await import("./profile-form");

const PROFILE = {
  display_name: "Dana Reyes",
  headline: "E46 owner",
  location: "Boise",
  country: "US",
  store_note: "Posted within two days.",
  avatar_url: null,
  links: [{ label: "instagram", url: "https://instagram.com/dana" }],
  revision: "2026-12-17T10:00:00+00:00",
};

const FIELDS = [
  "Avatar",
  "Display name",
  "Headline optional",
  "Location optional",
  "Country optional",
  "Store note optional",
  "Website optional",
  "Instagram optional",
  "YouTube optional",
];

let root: Root;
let host: HTMLDivElement;

beforeEach(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  vi.clearAllMocks();
  mocks.save.mockResolvedValue({ ok: "Sheet saved.", revision: "2026-12-17T10:05:00+00:00" });
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
});

afterEach(() => {
  act(() => root.unmount());
  host.remove();
});

const draw = (place: "dialog" | "page") => act(() => root.render(<ProfileForm place={place} userId="member-1" profile={PROFILE} />));
const labels = () => [...host.querySelectorAll("label.field__label")].map((label) => label.textContent);
const control = (name: string) => host.querySelector<HTMLInputElement | HTMLSelectElement>(`[name="${name}"]`)!;
const submit = () => act(async () => host.querySelector("form")!.requestSubmit());
const sent = () => Object.fromEntries(mocks.save.mock.calls.at(-1)![1] as FormData);

function type(name: string, value: string) {
  const el = control(name);
  act(() => {
    Object.getOwnPropertyDescriptor(Object.getPrototypeOf(el), "value")!.set!.call(el, value);
    el.dispatchEvent(new Event(el instanceof HTMLSelectElement ? "change" : "input", { bubbles: true }));
  });
}

describe.each(["dialog", "page"] as const)("the profile form in a %s", (place) => {
  it("has every field, in one order", () => {
    draw(place);
    expect(labels()).toEqual(FIELDS);
    expect(host.querySelector("button[type=submit]")?.textContent).toBe("Save profile");
    expect([...host.querySelectorAll("button")].map((button) => button.textContent)).toContain("Change photo");
  });

  it("sends every field in one post", async () => {
    draw(place);
    type("headline", "Single turbo, slowly");
    type("country", "GB");
    await submit();
    expect(sent()).toEqual({
      avatar_url: "",
      profile_revision: PROFILE.revision,
      display_name: "Dana Reyes",
      headline: "Single turbo, slowly",
      location: "Boise",
      country: "GB",
      store_note: "Posted within two days.",
      link_website: "",
      link_instagram: "https://instagram.com/dana",
      link_youtube: "",
    });
  });

  it("says it saved, keeps what was typed, and takes the word back when a field changes", async () => {
    draw(place);
    type("country", "GB");
    await submit();
    expect(host.textContent).toContain("Profile saved");
    // React resets a form after its action: the choice stays.
    expect(control("country").value).toBe("GB");
    type("location", "Leeds");
    expect(host.textContent).not.toContain("Profile saved");
  });

  it("keeps what was typed when the save is refused, and says why", async () => {
    mocks.save.mockResolvedValue({ error: "Keep the display name under 80 characters." });
    draw(place);
    type("display_name", "N".repeat(81));
    await submit();
    expect(host.querySelector('[role="alert"]:not(:empty)')?.textContent).toBe("Keep the display name under 80 characters.");
    expect(control("display_name").value).toBe("N".repeat(81));
  });

  it("sends a new photo once it is uploaded, into the member's own folder", async () => {
    mocks.upload.mockResolvedValue({ uploaded: [{ url: "https://cdn.example/avatars/member-1/new.jpg" }], failed: [] });
    draw(place);
    const file = host.querySelector<HTMLInputElement>('input[type="file"]')!;
    Object.defineProperty(file, "files", { value: [new File(["x"], "me.jpg", { type: "image/jpeg" })], configurable: true });
    await act(async () => {
      file.dispatchEvent(new Event("change", { bubbles: true }));
    });
    expect(mocks.upload).toHaveBeenCalledWith(expect.objectContaining({ bucket: "avatars", pathPrefix: "member-1", maxBytes: 2 * 1024 * 1024 }));
    await submit();
    expect(sent().avatar_url).toBe("https://cdn.example/avatars/member-1/new.jpg");
  });
});
