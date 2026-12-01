import Link from "next/link";
import { BookSummary, Library, SiteSettings } from "@/lib/types";

export function Mark({ size = 30 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" aria-hidden="true">
      <rect width="64" height="64" rx="14" fill="#111" />
      <path d="M32 20c-5-4-12-5-18-4v28c6-1 13 0 18 4 5-4 12-5 18-4V16c-6-1-13 0-18 4z" fill="#fff" />
      <path d="M32 20v28" stroke="#E1251A" strokeWidth="3" strokeLinecap="round" />
    </svg>
  );
}

/** 지은이 이름 목록 (책이 많은 순) */
export function authorsOf(books: BookSummary[]) {
  const map = new Map<string, number>();
  for (const b of books) {
    const name = b.author.trim();
    if (name) map.set(name, (map.get(name) ?? 0) + 1);
  }
  return [...map.entries()].map(([name, count]) => ({ name, count })).sort((a, b) => b.count - a.count || a.name.localeCompare(b.name, "ko"));
}

export function SiteHeader({ settings, libraries, current, hasAuthors }: { settings: SiteSettings; libraries: Library[]; current?: string; hasAuthors?: boolean }) {
  const on = (key?: string) => (current === key ? { className: "on", "aria-current": "page" as const } : {});
  return (
    <header className="hd">
      <div className="wrap">
        <Link href="/" className="logo">
          {settings.site_name}
        </Link>
        <nav className="nav" aria-label="책장 고르기">
          <Link href="/" {...on(undefined)}>
            전체
          </Link>
          {libraries.map((l) => (
            <Link key={l.id} href={`/library/${l.id}`} {...on(l.id)}>
              {l.name}
            </Link>
          ))}
          {hasAuthors && (
            <Link href="/authors" {...on("authors")}>
              지은이
            </Link>
          )}
        </nav>
      </div>
    </header>
  );
}

export function SiteFoot({ settings }: { settings: SiteSettings }) {
  return (
    <footer className="ft">
      <div className="wrap">
        <span>
          <b>{settings.site_name}</b>
          {settings.tagline ? ` — ${settings.tagline}` : ""}
        </span>
        <Link href="/admin">관리자</Link>
      </div>
    </footer>
  );
}
