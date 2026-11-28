import { ArrowUpRight } from "lucide-react";

interface FooterProps {
  copyrightYear: number;
}

export function Footer({ copyrightYear }: FooterProps) {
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
            className="site-link"
          >
            <span>thamarai.dev</span>
            <ArrowUpRight
              className="site-link-icon"
              size={14}
              strokeWidth={1.5}
              aria-hidden="true"
            />
          </a>
          <span className="site-footer-copy">© {copyrightYear}</span>
        </div>
      </div>
    </footer>
  );
}
