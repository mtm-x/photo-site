import type { Metadata } from "next";
import { Newsreader } from "next/font/google";
import "./globals.css";

const newsreader = Newsreader({
  subsets: ["latin"],
  style: ["normal", "italic"],
  variable: "--font-serif",
  display: "swap",
});

export const metadata: Metadata = {
  metadataBase: new URL("https://thamarai.me"),
  title: {
    default: "Thamaraimanalan M — Photography",
    template: "%s | Thamaraimanalan M",
  },
  description:
    "Photography by Thamaraimanalan M.",
  openGraph: {
    title: "Thamaraimanalan M — Photography",
    description: "Photography by Thamaraimanalan M.",
    url: "https://thamarai.me",
    siteName: "thamarai.me",
    type: "website",
  },
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en" className={newsreader.variable}>
      <body className="bg-black text-[#ebe6dd] antialiased selection:bg-[#c59b6d] selection:text-black font-serif">
        {children}
        <div className="grain pointer-events-none fixed inset-0 z-50 opacity-[0.025]" aria-hidden="true" />
      </body>
    </html>
  );
}
