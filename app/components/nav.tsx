import { ArrowUpRight } from "lucide-react";
import Link from "next/link";

export function Navigation() {
  return (
    <header className="site-header">
      <div className="site-header-inner">
        <Link href="/" className="site-wordmark nav-link">
          thamarai.me
        </Link>
        <nav className="site-nav" aria-label="Primary">
          <a
            href="https://thamarai.dev"
            target="_blank"
            rel="noreferrer"
            className="nav-link"
          >
            Portfolio
            <ArrowUpRight size={13} strokeWidth={1.5} aria-hidden="true" />
          </a>
        </nav>
      </div>
    </header>
  );
}
