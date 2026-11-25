import { ArrowUpRight } from "lucide-react";

export function Footer() {
  return (
    <footer className="site-footer">
      <div className="site-footer-row">
        <span>© {new Date().getFullYear()} Thamaraimanalan M</span>
        <div className="site-footer-actions">
          <a
            href="https://thamarai.dev"
            target="_blank"
            rel="noreferrer"
            className="site-footer-action"
          >
            thamarai.dev <ArrowUpRight size={13} strokeWidth={1.5} aria-hidden="true" />
          </a>
          <a href="#top" className="site-footer-action">
            Back to top ↑
          </a>
        </div>
      </div>
      <div className="site-footer-wordmark" aria-hidden="true">
        Thamaraimanalan
      </div>
    </footer>
  );
}
