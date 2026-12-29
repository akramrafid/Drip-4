import type { Metadata } from "next";
import { GeistSans } from "geist/font/sans";
import { GeistMono } from "geist/font/mono";
import "@fontsource-variable/noto-sans-bengali";
import { SmoothScroll } from "@/components/smooth-scroll";
import { DEFAULT_OG_IMAGE, getMetadataBase, toAbsoluteMediaUrl } from "@/lib/seo/metadata";
import "./globals.css";

export const metadata: Metadata = {
  metadataBase: getMetadataBase(),
  title: {
    default: "DRIP 4 | Streetwear Hoodies & Full Sleeves in Bangladesh",
    template: "%s | DRIP 4",
  },
  description:
    "Shop DRIP 4 hoodies, full sleeves and knit sweaters from Sylhet. Cash on delivery, with home delivery across Bangladesh.",
  openGraph: {
    type: "website",
    siteName: "DRIP 4",
    locale: "en_BD",
    images: [{ url: toAbsoluteMediaUrl(DEFAULT_OG_IMAGE) }],
  },
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="en"
      suppressHydrationWarning
      className={`${GeistSans.variable} ${GeistMono.variable} h-full antialiased`}
    >
      <body suppressHydrationWarning className="min-h-full flex flex-col">
        <SmoothScroll />
        {children}
      </body>
    </html>
  );
}
