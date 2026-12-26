import { readFileSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

import { PHOTO_LIMITS, photoLimitReached, photoLimitsLine } from "./photo-limits";
import { SERVER_UPLOAD_MAX_BYTES } from "./upload-limits";

const read = (path: string) => readFileSync(join(process.cwd(), path), "utf8");

describe("what each uploader says it takes, before a photo is chosen", () => {
  it("says how many, which types and how large, in one wording", () => {
    expect(photoLimitsLine("listing")).toBe("Up to 12 photos. JPEG, PNG or WebP, 4 MB each. A larger photo is made smaller first.");
    expect(photoLimitsLine("car")).toBe("Up to 48 photos. JPEG, PNG or WebP, 4 MB each. A larger photo is made smaller first.");
    // Evidence is kept exactly as taken: nothing is made smaller.
    expect(photoLimitsLine("evidence")).toBe("Up to 8 photos. JPEG, PNG or WebP, 10 MB each.");
  });

  it("says so when more were chosen than there is room for", () => {
    expect(photoLimitReached("listing")).toBe("A listing takes up to 12 photos.");
    expect(photoLimitReached("car")).toBe("A car takes up to 48 photos.");
  });

  it("states the numbers the code and the database already hold", () => {
    // A listing: the save keeps 12.
    expect(read("src/app/(product)/sell/actions.ts")).toContain(`keepValidGalleryImages(safeParseJson(formData.get("image_urls")), ${PHOTO_LIMITS.listing.max}, user.id)`);
    // A car's gallery: the database refuses the 49th.
    const baseline = read("supabase/migrations/20261111130000_baseline.sql");
    expect(baseline).toContain(`>=${PHOTO_LIMITS.car.max} then raise exception 'A gallery can hold up to ${PHOTO_LIMITS.car.max} photos'`);
    // Evidence: 8 from each side, and the bucket's own size limit.
    expect(baseline).toContain(`You''ve attached the maximum of ${PHOTO_LIMITS.evidence.max} photos.`);
    expect(baseline).toContain(`values ('dispute-evidence', 'dispute-evidence', false, ${PHOTO_LIMITS.evidence.maxBytes},`);
    // Photos through the photo route: the server's ceiling.
    expect(PHOTO_LIMITS.listing.maxBytes).toBe(SERVER_UPLOAD_MAX_BYTES);
    expect(PHOTO_LIMITS.car.maxBytes).toBe(SERVER_UPLOAD_MAX_BYTES);
  });
});
