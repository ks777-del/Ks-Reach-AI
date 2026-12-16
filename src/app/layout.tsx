import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";
import { fontVariables } from "@/lib/fonts";
import "./globals.css";

export const metadata: Metadata = {
  title: "KS REACH AI — Turn one video into a week of viral shorts",
  description:
    "Paste a YouTube, Instagram, X or Facebook link. KS REACH AI finds the viral moments, adds animated subtitles, lets you fine-tune every cut, and auto-posts to all your socials.",
};

export const viewport: Viewport = { themeColor: "#F3ECE0" };

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" className={fontVariables}>
      <body className="bg-cream font-body text-ink antialiased">{children}</body>
    </html>
  );
}
