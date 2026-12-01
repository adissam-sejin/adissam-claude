import Link from "next/link";
import { BookSummary } from "@/lib/types";

/** 표지가 없을 때 쓰는 색 (책 id 로 고름) */
const FALLBACK = ["#E1251A", "#1f1f1f", "#8A5A33", "#3D6B5C", "#3B5B8C", "#B8860B"];
export function fallbackColor(id: string) {
  let n = 0;
  for (const c of id) n = (n * 31 + c.charCodeAt(0)) >>> 0;
  return FALLBACK[n % FALLBACK.length];
}
/** 표지의 가로:세로 비율 (너무 길쭉하거나 넓적하면 다듬음) */
export function coverRatio(b: { page_w: number; page_h: number }) {
  const r = b.page_w > 0 && b.page_h > 0 ? b.page_w / b.page_h : 0.72;
  return Math.min(1.9, Math.max(0.55, r));
}
/** 미리보기로만 공개한 책인지 */
export const isPreview = (b: { preview_pages: number; page_count: number }) => b.preview_pages > 0 && b.preview_pages < b.page_count;

/**
 * 표지 한 장. fit 은 놓일 칸의 가로:세로 비율 — 칸보다 길쭉하면 높이에, 넓적하면 너비에 맞춥니다.
 */
export function Cover({ book, base, fit = 0.75 }: { book: BookSummary; base: string; fit?: number }) {
  const r = coverRatio(book);
  return (
    <span className="cover" style={{ aspectRatio: String(r), ...(r <= fit ? { height: "100%" } : { width: "100%" }) }}>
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

/** 표지 격자 — 책 소개 페이지로 이어집니다 */
export function BookGrid({ books, base, empty }: { books: BookSummary[]; base: string; empty?: string }) {
  if (!books.length) return <p className="grid-empty">{empty ?? "아직 책이 없어요."}</p>;
  return (
    <ul className="grid">
      {books.map((b) => (
        <li key={b.id}>
          <Link className="card" href={`/book/${b.id}`}>
            <span className="tile">
              <Cover book={b} base={base} />
              {isPreview(b) && <i className="badge">미리보기</i>}
            </span>
            <span className="card-title">{b.title}</span>
            {b.author ? <span className="card-author">{b.author}</span> : null}
          </Link>
        </li>
      ))}
    </ul>
  );
}
