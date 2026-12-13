import type { Metadata, Viewport } from "next";
import { Space_Grotesk } from "next/font/google";
import "./globals.css";
import Providers from "./providers";

const spaceGrotesk = Space_Grotesk({ subsets: ["latin"], variable: "--font-sg", display: "swap" });

export const metadata: Metadata = {
  title: { default: "NanoScan: PCB defect detection", template: "%s · NanoScan" },
  description: "Find and classify manufacturing defects on printed circuit boards.",
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: "#ffffff",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={spaceGrotesk.variable}>
      {/* Browser extensions such as Grammarly add attributes to <body> before React hydrates. */}
      <body suppressHydrationWarning>
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
