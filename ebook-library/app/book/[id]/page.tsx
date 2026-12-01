import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import CopyLink from "@/components/CopyLink";
import { BookGrid, Cover, isPreview } from "@/components/Shelf";
import { authorsOf, SiteFoot, SiteHeader } from "@/components/SiteHeader";
import { getBook, getState, isUuid, store } from "@/lib/store";

export const dynamic = "force-dynamic";
type Props = { params: Promise<{ id: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { id } = await params;
  const found = isUuid(id) ? await getBook(id) : null;
  if (!found) return {};
  const { book } = found;
  const { settings } = await getState();
  const title = `${book.title} · ${settings.site_name}`;
  const description = book.description || (book.author ? `${book.author} 지음` : settings.tagline);
  const base = store().filesBase;
  // 카카오톡·SNS 에 링크를 붙이면 표지가 미리보기로 보이도록
  const images = book.cover && base.startsWith("http") ? [{ url: base + book.cover }] : undefined;
  return { title, description, openGraph: { title: book.title, description, images, type: "book" } };
}

/** 책 소개 페이지 */
export default async function BookPage({ params }: Props) {
  const { id } = await params;
  const found = isUuid(id) ? await getBook(id) : null;
  if (!found || found.book.pages.length === 0) notFound();
  const { book, library } = found;
  const st = await getState();
  const base = store().filesBase;
  const author = book.author.trim();
  const byAuthor = author ? st.books.filter((b) => b.id !== book.id && b.author.trim() === author).slice(0, 5) : [];
  const skip = new Set([book.id, ...byAuthor.map((b) => b.id)]);
  const sameShelf = library ? st.books.filter((b) => b.library_id === library.id && !skip.has(b.id)).slice(0, 5) : [];
  const preview = isPreview(book);
  return (
    <div className="site">
      <SiteHeader settings={st.settings} libraries={st.libraries} current={library?.id} hasAuthors={authorsOf(st.books).length > 0} />
      <main className="wrap main">
        <article className="detail">
          <Link className="detail-cover" href={`/book/${book.id}/read`} aria-label="책 펼쳐 보기">
            <Cover book={book} base={base} fit={0.85} />
          </Link>
          <div className="detail-info">
            {library ? (
              <Link className="detail-shelf" href={`/library/${library.id}`}>
                {library.name}
              </Link>
            ) : null}
            <h1>{book.title}</h1>
            {author ? (
              <p className="detail-by">
                <Link href={`/author/${encodeURIComponent(author)}`}>{author}</Link> 지음
              </p>
            ) : null}
            <dl className="detail-meta">
              <div>
                <dt>쪽수</dt>
                <dd>{book.page_count}쪽</dd>
              </div>
              <div>
                <dt>공개</dt>
                <dd>{preview ? `처음 ${book.preview_pages}쪽 미리보기` : "전체 공개"}</dd>
              </div>
            </dl>
            <div className="detail-actions">
              <Link className="btn primary big" href={`/book/${book.id}/read`}>
                {preview ? "미리보기" : "책 펼쳐 보기"}
              </Link>
              {book.link_url ? (
                <a className="btn big" href={book.link_url} target="_blank" rel="noopener noreferrer">
                  책 더 알아보기
                </a>
              ) : null}
              <CopyLink path={`/book/${book.id}`} />
            </div>
            {book.description ? <p className="detail-desc">{book.description}</p> : null}
          </div>
        </article>
        {byAuthor.length > 0 && (
          <section className="sec">
            <div className="sec-head">
              <h2>{author}의 다른 책</h2>
            </div>
            <BookGrid books={byAuthor} base={base} />
          </section>
        )}
        {sameShelf.length > 0 && library && (
          <section className="sec">
            <div className="sec-head">
              <h2>{library.name}의 다른 책</h2>
              <Link className="sec-more" href={`/library/${library.id}`}>
                전체 보기
              </Link>
            </div>
            <BookGrid books={sameShelf} base={base} />
          </section>
        )}
      </main>
      <SiteFoot settings={st.settings} />
    </div>
  );
}
