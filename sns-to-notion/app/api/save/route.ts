import { NextResponse } from "next/server";
import { checkPassword } from "@/lib/auth";
import { fetchPost, type PostData } from "@/lib/fetchPost";
import { downloadImages } from "@/lib/images";
import { createNotionPage, findExisting } from "@/lib/notion";
import { parseLink } from "@/lib/platform";
import { summarize } from "@/lib/summarize";

export const runtime = "nodejs";
export const maxDuration = 300; // Apify + AI 요약까지 1~2분 걸릴 수 있어요

const MAX_IMAGES = Number(process.env.MAX_IMAGES || 10);

interface Body {
  url?: string;
  note?: string;
  manualText?: string; // 자동으로 못 읽을 때 직접 붙여넣은 본문
  force?: boolean; // 이미 저장한 링크라도 다시 저장
  password?: string;
}

export async function POST(req: Request) {
  let body: Body;
  try {
    body = (await req.json()) as Body;
  } catch {
    return NextResponse.json({ error: "요청 형식이 올바르지 않아요." }, { status: 400 });
  }

  const authError = checkPassword(req.headers.get("x-app-password") ?? body.password);
  if (authError) return NextResponse.json({ error: authError }, { status: 401 });

  const link = parseLink(body.url ?? "");
  if (!link) {
    return NextResponse.json(
      { error: "인스타그램 게시물(/p/, /reel/) 또는 스레드 게시물(/@아이디/post/) 링크를 넣어 주세요." },
      { status: 400 },
    );
  }

  try {
    if (!body.force) {
      const existing = await findExisting(link.url);
      if (existing) return NextResponse.json({ duplicate: true, notionUrl: existing.url });
    }

    let post: PostData;
    const manual = body.manualText?.trim();
    if (manual) {
      post = {
        platform: link.platform,
        url: link.url,
        author: link.platform === "threads" ? `@${link.url.match(/\/@([^/]+)\//)?.[1] ?? ""}` : "",
        text: manual,
        imageUrls: [],
        source: "manual",
      };
    } else {
      post = await fetchPost(link);
    }

    const images = await downloadImages(post.imageUrls, MAX_IMAGES);
    const summary = await summarize(post, images, body.note);
    const page = await createNotionPage(post, summary, images, body.note);

    return NextResponse.json({
      ok: true,
      notionUrl: page.url,
      title: summary.title,
      summary: summary.summary,
      category: summary.category,
      tags: summary.tags,
      platform: link.platform,
      imageCount: images.length,
      source: post.source,
    });
  } catch (e) {
    console.error(e);
    const message = e instanceof Error ? e.message : String(e);
    const needsManual = /읽지 못했|직접 붙여넣/.test(message);
    return NextResponse.json({ error: message, needsManual }, { status: 500 });
  }
}
