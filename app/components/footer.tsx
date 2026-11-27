import { ArrowUpRight } from "lucide-react";

export function Footer() {
  return (
    <footer className="site-footer">
      <div className="site-footer-inner">
        <div className="site-footer-brand">
          <p className="site-footer-name">
            Thamaraimanalan <em className="site-footer-initial">M</em>
          </p>
          <p className="site-footer-tagline">Personal photography archive.</p>
        </div>

        <div className="site-footer-meta">
          <a
            href="https://thamarai.dev"
            target="_blank"
            rel="noreferrer"
            className="nav-link"
          >
            thamarai.dev
            <ArrowUpRight size={13} strokeWidth={1.5} aria-hidden="true" />
          </a>
          <span className="site-footer-copy">© {new Date().getFullYear()}</span>
        </div>
      </div>
    </footer>
  );
}
