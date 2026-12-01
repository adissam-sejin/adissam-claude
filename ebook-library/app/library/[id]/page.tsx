import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Shelf } from "@/components/Shelf";
import { SiteFoot, SiteHeader } from "@/components/SiteHeader";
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
      <SiteHeader settings={st.settings} libraries={st.libraries} current={lib.id} />
      <main className="wrap site-main">
        <section className="lib">
          <div className="lib-head">
            <h1>{lib.name}</h1>
            <span className="lib-count">{books.length}권</span>
          </div>
          {lib.description ? <p className="lib-desc">{lib.description}</p> : null}
          <Shelf books={books} base={store().filesBase} empty="이 책장에는 아직 책이 없어요." />
        </section>
      </main>
      <SiteFoot settings={st.settings} />
    </div>
  );
}
