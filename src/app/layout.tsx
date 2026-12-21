import type { Metadata } from "next";
import { Geist, Newsreader } from "next/font/google";
import { Toaster } from "sonner";
import "./globals.css";

const sans = Geist({ subsets: ["latin"], variable: "--font-geist", display: "swap" });
const display = Newsreader({ subsets: ["latin"], variable: "--font-newsreader", display: "swap", axes: ["opsz"] });

export const metadata: Metadata = {
  title: { default: "Marketing Brain", template: "%s · Marketing Brain" },
  description: "The shared workspace for a brand and its agencies.",
  robots: { index: false, follow: false },
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en-AU" className={`${sans.variable} ${display.variable}`}>
      <body>
        {children}
        <Toaster position="bottom-right" closeButton toastOptions={{ className: "toast" }} />
      </body>
    </html>
  );
}
