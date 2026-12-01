import Link from "next/link";
import { BookSummary } from "@/lib/types";

/** 표지가 없을 때 쓰는 색 (책 id 로 고름) */
const FALLBACK = ["#E1251A", "#2B2A2A", "#8A5A33", "#3D6B5C", "#3B5B8C", "#B8860B"];
export function fallbackColor(id: string) {
  let n = 0;
  for (const c of id) n = (n * 31 + c.charCodeAt(0)) >>> 0;
  return FALLBACK[n % FALLBACK.length];
}
/** 책장에 세울 때의 가로:세로 비율 (너무 길쭉하거나 넓적하면 다듬음) */
export function coverRatio(b: { page_w: number; page_h: number }) {
  const r = b.page_w > 0 && b.page_h > 0 ? b.page_w / b.page_h : 0.72;
  return Math.min(1.9, Math.max(0.55, r));
}

export function Cover({ book, base }: { book: BookSummary; base: string }) {
  return (
    <span className="cover" style={{ aspectRatio: String(coverRatio(book)) }}>
      {book.cover ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={base + book.cover} alt="" loading="lazy" draggable={false} />
      ) : (
        <span className="cover-blank" style={{ background: fallbackColor(book.id) }}>
          {book.title}
        </span>
      )}
    </span>
  );
}

export function Shelf({ books, base, empty }: { books: BookSummary[]; base: string; empty?: string }) {
  if (!books.length) return <p className="shelf-empty">{empty ?? "아직 책이 없어요."}</p>;
  return (
    <ul className="shelf">
      {books.map((b) => (
        <li key={b.id}>
          <Link className="book" href={`/book/${b.id}`} title={b.title}>
            <span className="book-stand">
              <Cover book={b} base={base} />
            </span>
            <span className="book-title">{b.title}</span>
            {b.author ? <span className="book-author">{b.author}</span> : null}
          </Link>
        </li>
      ))}
    </ul>
  );
}
