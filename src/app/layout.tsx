import type { Metadata, Viewport } from "next";

import { SkipLink } from "@/components/skip-link";

import { atkinson, atkinsonMono } from "./fonts";
import "./globals.css";

export const metadata: Metadata = {
  title: { template: "%s · UniServe", default: "UniServe" },
  description: "Request university services and follow them to the finish.",
};

export const viewport: Viewport = {
  themeColor: "#f4f6f5",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={`${atkinson.variable} ${atkinsonMono.variable} h-full antialiased`}>
      <body className="flex min-h-full flex-col">
        <SkipLink />
        {children}
      </body>
    </html>
  );
}
