import type { MetadataRoute } from "next";

/**
 * DRVN added to a phone's home screen: its name, and the icons drawn from
 * the wordmark (scripts/brand-icons.mjs). The colours are the light page's.
 */
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "DRVN",
    short_name: "DRVN",
    description: "The marketplace for parts for modified cars.",
    start_url: "/",
    display: "standalone",
    background_color: "#ececea",
    theme_color: "#ececea",
    icons: [
      { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png" },
      { src: "/icons/maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
