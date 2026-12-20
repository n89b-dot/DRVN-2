import type { Metadata } from "next";
import { headers } from "next/headers";

import { MotionPolicy } from "@/components/ui";
import { LEAVING_SCRIPT } from "@/lib/leaving";
import { ReaderTimeZone } from "@/lib/reader-time-zone";
import { SITE_DESCRIPTION } from "@/lib/share-copy";
import { siteUrl } from "@/lib/site";
import { interTightFaces } from "@/lib/fonts/inter-tight";
import "./globals.css";

// Runs before paint; a request nonce authorizes the theme bootstrap.
const THEME_INIT_SCRIPT = `(function(){try{var m=document.cookie.match(/(?:^|; )ls-theme=([^;]*)/);if(m&&decodeURIComponent(m[1])==="night"){document.documentElement.dataset.theme="dark";}}catch(e){}})();`;

/**
 * The root description is the product, not one door (F-2). DRVN is
 * car-centred with two ways in, so the site-wide wording leads with the car
 * and names both; marketplace routes override it with marketplace wording,
 * which is what a parts search engine should find.
 */
const description = SITE_DESCRIPTION;

export const metadata: Metadata = {
  // Without metadataBase every relative OpenGraph/Twitter URL resolves against
  // nothing, so shared links unfurled without artwork.
  metadataBase: new URL(siteUrl()),
  title: {
    default: "DRVN — The parts marketplace for modified cars",
    template: "%s",
  },
  description,
  applicationName: "DRVN",
  openGraph: {
    siteName: "DRVN",
    type: "website",
    locale: "en",
    description,
  },
  twitter: { card: "summary_large_image", description },
};

export default async function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const nonce = (await headers()).get("x-nonce") ?? undefined;
  return (
    <html
      lang="en"
      data-scroll-behavior="smooth"
      className={`${interTightFaces} h-full antialiased`}
      suppressHydrationWarning
    >
      <head>
        {/* Browsers hide a nonce from the DOM once the script has run, so the
            client always sees "" — expected, not a mismatch worth a warning
            on every page load (it buried real hydration errors). */}
        <script nonce={nonce} suppressHydrationWarning dangerouslySetInnerHTML={{ __html: THEME_INIT_SCRIPT }} />
        <script nonce={nonce} suppressHydrationWarning dangerouslySetInnerHTML={{ __html: LEAVING_SCRIPT }} />
      </head>
      <body className="min-h-full">
        <MotionPolicy>{children}</MotionPolicy>
        {/* The reader's zone, told from the first page of a visit (the front
            door, sign-in), so a member's pages start in it. */}
        <ReaderTimeZone />
      </body>
    </html>
  );
}
