import { JournalBrand } from "./journal-brand";

export function BlogFooter({ siteName }: { siteName: string }) {
  const year = String(new Date().getFullYear());
  return (
    <footer className="journal-footer" aria-label="页脚">
      <div className="journal-footer-inner">
        <div className="journal-footer-body">
          <div className="journal-footer-identity">
            <JournalBrand siteName={siteName} />
            <p lang="en">
              <span className="footer-copyright-full">© {year} Zheng Li. All rights reserved.</span>
              <span className="footer-copyright-short">© {year} Zheng Li.</span>
            </p>
          </div>
          <nav className="public-formats" aria-label="阅读格式">
            <a href="/feed.xml" lang="en">
              RSS
            </a>
            <a href="/sitemap.xml" lang="en">
              Sitemap
            </a>
            <a href="/llms.txt" lang="en">
              llms.txt
            </a>
          </nav>
        </div>
      </div>
      <div className="journal-footer-bottom">
        <div className="journal-footer-inner">
          <span className="location-signature" lang="en">
            <span className="location-dot" aria-hidden="true" />
            MADE IN BEIJING
          </span>
          <span className="footer-curiosity" lang="en">
            BUILT WITH CURIOSITY.
          </span>
          <a href="#main">
            返回顶部
            <span aria-hidden="true">↑</span>
          </a>
        </div>
      </div>
    </footer>
  );
}
