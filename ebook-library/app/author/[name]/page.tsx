import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { BookGrid } from "@/components/Shelf";
import { SiteFoot, SiteHeader } from "@/components/SiteHeader";
import { getState, store } from "@/lib/store";

export const dynamic = "force-dynamic";
type Props = { params: Promise<{ name: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const name = decodeURIComponent((await params).name);
  const { settings } = await getState();
  return { title: `${name} · ${settings.site_name}`, description: `${name}의 책` };
}

export default async function AuthorPage({ params }: Props) {
  const name = decodeURIComponent((await params).name);
  const st = await getState();
  const books = st.books.filter((b) => b.author.trim() === name);
  if (!books.length) notFound();
  return (
    <div className="site">
      <SiteHeader settings={st.settings} libraries={st.libraries} current="authors" hasAuthors />
      <main className="wrap main">
        <div className="page-head">
          <small>지은이</small>
          <h1>{name}</h1>
          <span className="sec-count">{books.length}</span>
        </div>
        <BookGrid books={books} base={store().filesBase} />
      </main>
      <SiteFoot settings={st.settings} />
    </div>
  );
}
