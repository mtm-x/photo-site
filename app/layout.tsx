import type { Metadata } from "next";
import {
  Instrument_Serif,
  JetBrains_Mono,
  Space_Grotesk,
} from "next/font/google";
import "./globals.css";

const instrumentSerif = Instrument_Serif({
  subsets: ["latin"],
  weight: ["400"],
  style: ["normal", "italic"],
  variable: "--font-instrument-serif",
  display: "swap",
});

const spaceGrotesk = Space_Grotesk({
  subsets: ["latin"],
  weight: ["400", "500"],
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
 * Pre-hydration guard: keeps the hero monolith & plates hidden before first
 * paint so GSAP can run Phase 1 cleanly from below the viewport without a
 * flash of the settled state. Skipped when reduced motion is requested or JS
 * is off; falls back to revealing automatically if hydration stalls.
 */
const INTRO_GUARD = `(function(){try{var d=document.documentElement;if(window.matchMedia("(prefers-reduced-motion: reduce)").matches)return;d.setAttribute("data-intro","pending");setTimeout(function(){if(d.getAttribute("data-intro")==="pending")d.setAttribute("data-intro","timeout")},6000)}catch(e){}})()`;

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html
      lang="en"
      className={`${instrumentSerif.variable} ${spaceGrotesk.variable} ${jetBrainsMono.variable}`}
      suppressHydrationWarning
    >
      <head>
        <script dangerouslySetInnerHTML={{ __html: INTRO_GUARD }} />
      </head>
      <body>{children}</body>
    </html>
  );
}
