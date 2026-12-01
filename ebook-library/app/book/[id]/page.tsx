import type { Metadata } from "next";
import { notFound } from "next/navigation";
import Reader from "@/components/Reader";
import { getBook, getState, isUuid, store } from "@/lib/store";

export const dynamic = "force-dynamic";
type Props = { params: Promise<{ id: string }>; searchParams: Promise<{ p?: string }> };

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

export default async function BookPage({ params, searchParams }: Props) {
  const { id } = await params;
  const found = isUuid(id) ? await getBook(id) : null;
  if (!found || found.book.pages.length === 0) notFound();
  const start = Math.max(1, parseInt((await searchParams).p ?? "1", 10) || 1);
  const back = found.library ? { href: `/library/${found.library.id}`, label: found.library.name } : { href: "/", label: "책장" };
  return <Reader book={found.book} base={store().filesBase} back={back} startPage={start} />;
}
