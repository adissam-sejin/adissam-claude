import type { Metadata } from "next";
import Link from "next/link";
import { Shelf } from "@/components/Shelf";
import { SiteFoot, SiteHeader } from "@/components/SiteHeader";
import { getState, store } from "@/lib/store";

export const dynamic = "force-dynamic";
/** 첫 화면에서 책장 하나에 보여주는 책 수 (더 있으면 "모두 보기") */
const PREVIEW = 12;

export async function generateMetadata(): Promise<Metadata> {
  const { settings } = await getState();
  return { title: settings.site_name, description: settings.tagline, openGraph: { title: settings.site_name, description: settings.tagline } };
}

export default async function Home() {
  const st = await getState();
  const base = store().filesBase;
  const loose = st.books.filter((b) => !b.library_id);
  const nothing = st.libraries.length === 0 && st.books.length === 0;
  return (
    <div className="site">
      <SiteHeader settings={st.settings} libraries={st.libraries} />
      <main className="wrap site-main">
        {nothing && (
          <div className="welcome">
            <h1>아직 책장이 비어 있어요</h1>
            <p>관리자 화면에서 책장을 만들고 PDF를 올리면, 여기에 표지가 놓입니다.</p>
            <Link className="btn primary" href="/admin">
              관리자 화면으로
            </Link>
          </div>
        )}
        {st.libraries.map((lib) => {
          const books = st.books.filter((b) => b.library_id === lib.id);
          return (
            <section key={lib.id} className="lib">
              <div className="lib-head">
                <h2>
                  <Link href={`/library/${lib.id}`}>{lib.name}</Link>
                </h2>
                <span className="lib-count">{books.length}권</span>
                {books.length > PREVIEW && (
                  <Link className="lib-more" href={`/library/${lib.id}`}>
                    모두 보기
                  </Link>
                )}
              </div>
              {lib.description ? <p className="lib-desc">{lib.description}</p> : null}
              <Shelf books={books.slice(0, PREVIEW)} base={base} empty="이 책장에는 아직 책이 없어요." />
            </section>
          );
        })}
        {loose.length > 0 && (
          <section className="lib">
            <div className="lib-head">
              <h2>{st.libraries.length ? "그 밖의 책" : "책장"}</h2>
              <span className="lib-count">{loose.length}권</span>
            </div>
            <Shelf books={loose} base={base} />
          </section>
        )}
      </main>
      <SiteFoot settings={st.settings} />
    </div>
  );
}
