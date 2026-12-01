import type { Metadata } from "next";
import Link from "next/link";
import { authorsOf, SiteFoot, SiteHeader } from "@/components/SiteHeader";
import { getState } from "@/lib/store";

export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  const { settings } = await getState();
  return { title: `지은이 · ${settings.site_name}` };
}

export default async function AuthorsPage() {
  const st = await getState();
  const authors = authorsOf(st.books);
  return (
    <div className="site">
      <SiteHeader settings={st.settings} libraries={st.libraries} current="authors" hasAuthors />
      <main className="wrap main">
        <div className="page-head">
          <h1>지은이</h1>
          <span className="sec-count">{authors.length}</span>
        </div>
        {authors.length === 0 ? (
          <p className="grid-empty">아직 지은이가 적힌 책이 없어요.</p>
        ) : (
          <ul className="authors">
            {authors.map((a) => (
              <li key={a.name}>
                <Link href={`/author/${encodeURIComponent(a.name)}`}>
                  <b>{a.name}</b>
                  <span>{a.count}권</span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </main>
      <SiteFoot settings={st.settings} />
    </div>
  );
}
