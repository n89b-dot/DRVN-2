// Development only. A phone opens the dev server at the Mac's Wi-Fi address
// over http, where browsers leave out crypto.randomUUID; the forms that mint
// an id (sell, offers, messages, photo uploads) would stop there. The live
// site is https, so this is dropped from its build.
if (process.env.NODE_ENV === "development" && typeof crypto !== "undefined" && !crypto.randomUUID) {
  crypto.randomUUID = () => {
    const b = crypto.getRandomValues(new Uint8Array(16));
    b[6] = (b[6] & 0x0f) | 0x40;
    b[8] = (b[8] & 0x3f) | 0x80;
    const h = Array.from(b, (x) => x.toString(16).padStart(2, "0")).join("");
    return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
  };
}
