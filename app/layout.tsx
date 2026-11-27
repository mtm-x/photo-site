import type { Metadata } from "next";
import {
  Instrument_Serif,
  JetBrains_Mono,
  Space_Grotesk,
  Syne,
} from "next/font/google";
import "./globals.css";

const syne = Syne({
  subsets: ["latin"],
  weight: ["700", "800"],
  variable: "--font-syne",
  display: "swap",
});

const instrumentSerif = Instrument_Serif({
  subsets: ["latin"],
  weight: ["400"],
  style: ["normal", "italic"],
  variable: "--font-instrument-serif",
  display: "swap",
});

const spaceGrotesk = Space_Grotesk({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
  variable: "--font-space-grotesk",
  display: "swap",
});

const jetBrainsMono = JetBrains_Mono({
  subsets: ["latin"],
  weight: ["400", "500"],
  variable: "--font-jetbrains-mono",
  display: "swap",
});

export const metadata: Metadata = {
  metadataBase: new URL("https://thamarai.me"),
  title: {
    default: "Thamaraimanalan M — Photography",
    template: "%s | Thamaraimanalan M",
  },
  description: "Photography by Thamaraimanalan M.",
  openGraph: {
    title: "Thamaraimanalan M — Photography",
    description: "Photography by Thamaraimanalan M.",
    url: "https://thamarai.me",
    siteName: "thamarai.me",
    type: "website",
  },
};

/**
 * Pre-hydration guard: hides the gallery shell before first paint when the
 * intro is going to play, so the archive never flashes underneath it.
 * Skipped when reduced motion is requested or when JS is off. Falls back to revealing the page if the
 * app hasn't hydrated within 8s.
 */
const INTRO_GUARD = `(function(){try{var d=document.documentElement;if(window.matchMedia("(prefers-reduced-motion: reduce)").matches)return;d.setAttribute("data-intro","pending");setTimeout(function(){if(d.getAttribute("data-intro")==="pending")d.setAttribute("data-intro","timeout")},8000)}catch(e){}})()`;

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html
      lang="en"
      className={`${syne.variable} ${instrumentSerif.variable} ${spaceGrotesk.variable} ${jetBrainsMono.variable}`}
      suppressHydrationWarning
    >
      <head>
        <script dangerouslySetInnerHTML={{ __html: INTRO_GUARD }} />
      </head>
      <body>{children}</body>
    </html>
  );
}
