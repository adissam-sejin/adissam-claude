import Link from "next/link";
import { Library, SiteSettings } from "@/lib/types";

export function Mark({ size = 30 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" aria-hidden="true">
      <rect width="64" height="64" rx="14" fill="#2B2A2A" />
      <path d="M32 20c-5-4-12-5-18-4v28c6-1 13 0 18 4 5-4 12-5 18-4V16c-6-1-13 0-18 4z" fill="#F4F1EA" />
      <path d="M32 20v28" stroke="#E1251A" strokeWidth="3" strokeLinecap="round" />
    </svg>
  );
}

export function SiteHeader({ settings, libraries, current }: { settings: SiteSettings; libraries: Library[]; current?: string }) {
  return (
    <header className="site-head">
      <div className="wrap">
        <Link href="/" className="site-brand">
          <Mark />
          <span>
            <b>{settings.site_name}</b>
            {settings.tagline ? <small>{settings.tagline}</small> : null}
          </span>
        </Link>
        {libraries.length > 0 && (
          <nav className="lib-nav" aria-label="책장 고르기">
            <Link href="/" className={current ? "" : "on"} aria-current={current ? undefined : "page"}>
              전체
            </Link>
            {libraries.map((l) => (
              <Link key={l.id} href={`/library/${l.id}`} className={current === l.id ? "on" : ""} aria-current={current === l.id ? "page" : undefined}>
                {l.name}
              </Link>
            ))}
          </nav>
        )}
      </div>
    </header>
  );
}

export function SiteFoot({ settings }: { settings: SiteSettings }) {
  return (
    <footer className="site-foot">
      <div className="wrap">
        <span>{settings.site_name}</span>
        <Link href="/admin">관리자</Link>
      </div>
    </footer>
  );
}
