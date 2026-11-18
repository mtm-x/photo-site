import { ArrowUpRight } from "lucide-react";
import Link from "next/link";

export function Navigation({ onReplayIntro }: { onReplayIntro?: () => void }) {
  return (
    <header className="sticky top-0 z-40 w-full border-b border-white/[0.06] bg-black/80 backdrop-blur-md">
      <div className="max-w-7xl mx-auto px-6 sm:px-10 lg:px-16 h-20 flex items-center justify-between">
        <Link href="/" className="font-serif text-xl sm:text-2xl text-white tracking-tight">
          thamarai<span className="text-[#c59b6d]">.me</span>
        </Link>
        <nav className="flex items-center gap-6 text-xs font-mono tracking-widest uppercase">
          {onReplayIntro && (
            <button
              onClick={onReplayIntro}
              type="button"
              className="text-[#8c877d] hover:text-white transition-colors"
            >
              Intro
            </button>
          )}
          <a
            href="https://thamarai.dev"
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-1 text-[#8c877d] hover:text-white transition-colors"
          >
            Portfolio
            <ArrowUpRight size={13} strokeWidth={1.5} aria-hidden="true" />
          </a>
        </nav>
      </div>
    </header>
  );
}
