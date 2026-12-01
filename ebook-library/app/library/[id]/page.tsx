import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { BookGrid } from "@/components/Shelf";
import { authorsOf, SiteFoot, SiteHeader } from "@/components/SiteHeader";
import { getState, store } from "@/lib/store";

export const dynamic = "force-dynamic";
type Props = { params: Promise<{ id: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { id } = await params;
  const st = await getState();
  const lib = st.libraries.find((l) => l.id === id);
  if (!lib) return {};
  const title = `${lib.name} · ${st.settings.site_name}`;
  return { title, description: lib.description || st.settings.tagline, openGraph: { title, description: lib.description || st.settings.tagline } };
}

export default async function LibraryPage({ params }: Props) {
  const { id } = await params;
  const st = await getState();
  const lib = st.libraries.find((l) => l.id === id);
  if (!lib) notFound();
  const books = st.books.filter((b) => b.library_id === lib.id);
  return (
    <div className="site">
      <SiteHeader settings={st.settings} libraries={st.libraries} current={lib.id} hasAuthors={authorsOf(st.books).length > 0} />
      <main className="wrap main">
        <div className="page-head">
          <h1>{lib.name}</h1>
          <span className="sec-count">{books.length}</span>
          {lib.description ? <p>{lib.description}</p> : null}
        </div>
        <BookGrid books={books} base={store().filesBase} empty="이 책장에는 아직 책이 없어요." />
      </main>
      <SiteFoot settings={st.settings} />
    </div>
  );
}
