import type { Metadata } from "next";
import Link from "next/link";
import { BookGrid, Cover, isPreview } from "@/components/Shelf";
import { authorsOf, SiteFoot, SiteHeader } from "@/components/SiteHeader";
import { getState, store } from "@/lib/store";

export const dynamic = "force-dynamic";
/** 첫 화면에서 책장 하나에 보여주는 책 수 (더 있으면 "전체 보기") */
const PREVIEW = 10;

export async function generateMetadata(): Promise<Metadata> {
  const { settings } = await getState();
  return { title: settings.site_name, description: settings.tagline, openGraph: { title: settings.site_name, description: settings.tagline } };
}

export default async function Home() {
  const st = await getState();
  const base = store().filesBase;
  const loose = st.books.filter((b) => !b.library_id);
  const nothing = st.books.length === 0;
  // 가장 최근에 올린 책을 맨 위에 크게 소개
  const featured = [...st.books].sort((a, b) => b.created_at.localeCompare(a.created_at))[0];
  return (
    <div className="site">
      <SiteHeader settings={st.settings} libraries={st.libraries} hasAuthors={authorsOf(st.books).length > 0} />
      {featured && (
        <section className="hero">
          <div className="wrap">
            <div className="hero-text">
              <small>새로 나온 책</small>
              <h1>{featured.title}</h1>
              {featured.author ? <p className="hero-by">{featured.author}</p> : null}
              {featured.description ? <p className="hero-desc">{featured.description}</p> : null}
              <div className="hero-actions">
                <Link className="btn primary big" href={`/book/${featured.id}/read`}>
                  {isPreview(featured) ? "미리보기" : "책 펼쳐 보기"}
                </Link>
                <Link className="btn big" href={`/book/${featured.id}`}>
                  책 소개
                </Link>
              </div>
            </div>
            <Link className="hero-cover" href={`/book/${featured.id}/read`} aria-label={`${featured.title} 펼쳐 보기`}>
              <Cover book={featured} base={base} fit={0.9} />
            </Link>
          </div>
        </section>
      )}
      <main className="wrap main">
        {nothing && (
          <div className="welcome">
            <h1>아직 올라온 책이 없어요</h1>
            <p>관리자 화면에서 책장을 만들고 PDF를 올리면, 여기에 표지가 놓입니다.</p>
            <Link className="btn primary big" href="/admin">
              관리자 화면으로
            </Link>
          </div>
        )}
        {st.libraries.map((lib) => {
          const books = st.books.filter((b) => b.library_id === lib.id);
          if (!books.length) return null;
          return (
            <section key={lib.id} className="sec">
              <div className="sec-head">
                <h2>
                  <Link href={`/library/${lib.id}`}>{lib.name}</Link>
                </h2>
                <span className="sec-count">{books.length}</span>
                <Link className="sec-more" href={`/library/${lib.id}`}>
                  전체 보기
                </Link>
              </div>
              {lib.description ? <p className="sec-desc">{lib.description}</p> : null}
              <BookGrid books={books.slice(0, PREVIEW)} base={base} />
            </section>
          );
        })}
        {loose.length > 0 && (
          <section className="sec">
            <div className="sec-head">
              <h2>{st.libraries.length ? "그 밖의 책" : "모든 책"}</h2>
              <span className="sec-count">{loose.length}</span>
            </div>
            <BookGrid books={loose} base={base} />
          </section>
        )}
      </main>
      <SiteFoot settings={st.settings} />
    </div>
  );
}
