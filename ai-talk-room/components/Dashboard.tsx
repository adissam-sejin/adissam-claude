"use client";

import { useState } from "react";
import { Platform, PLATFORM_LABEL, PLATFORM_LOGO, Post, STATUS_SUB_LABEL, statusGroup, StatusGroup } from "@/lib/types";
import type { AppState } from "./App";
import { Avatar } from "./Chat";

interface Props {
  state: AppState;
  tab: "list" | "todo";
  setTab: (t: "list" | "todo") => void;
  todoCount: number;
  onOpen: (id: string) => void;
  onQuick: (p: Platform) => void;
  onAction: (id: string, action: string, extra?: Record<string, unknown>) => void;
}

const PLATFORMS: Platform[] = ["naver", "youtube", "instagram", "threads"];
const STATUS_FILTERS: { key: "all" | StatusGroup; label: string }[] = [
  { key: "all", label: "전체" },
  { key: "reviewing", label: "검수중" },
  { key: "pending", label: "승인대기" },
  { key: "approved", label: "승인완료" },
  { key: "published", label: "발행완료" },
];

const KIND_LABEL: Record<Platform, string> = {
  naver: "블로그 글",
  youtube: "영상 기획안",
  instagram: "카드뉴스",
  threads: "짧은 글",
};

function ago(iso: string) {
  const s = (Date.now() - new Date(iso).getTime()) / 1000;
  if (s < 60) return "방금";
  if (s < 3600) return `${Math.floor(s / 60)}분 전`;
  if (s < 86400) return `${Math.floor(s / 3600)}시간 전`;
  return `${Math.floor(s / 86400)}일 전`;
}

export function PostCard({ post, state, onOpen, children }: { post: Post; state: AppState; onOpen: (id: string) => void; children?: React.ReactNode }) {
  const g = statusGroup(post.status);
  const members = state.settings.members ?? [];
  const writer = state.settings.roles?.writer;
  const reviewer = state.settings.roles?.reviewer;
  const manual = post.status === "approved" && !!post.publish_error;
  return (
    <article className={`post-card st-${g}`} onClick={() => onOpen(post.id)}>
      <div className="post-top">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={PLATFORM_LOGO[post.platform]} alt="" className="plat-logo" />
        <span className="post-kind">
          {PLATFORM_LABEL[post.platform]} · {KIND_LABEL[post.platform]}
          {post.slides.length > 0 && (post.platform === "youtube" ? ` · 썸네일 ${post.slides.length}안` : ` · ${post.slides.length}장`)}
        </span>
        <span className={`status-chip st-${manual ? "manual" : g}`}>{manual ? "직접 올리기" : STATUS_SUB_LABEL[post.status]}</span>
      </div>
      <h3 className="post-title">{post.title}</h3>
      {post.content && <p className="post-preview">{post.content.slice(0, 110)}</p>}
      {post.slides.length > 0 && (
        <div className={`post-thumbs ${post.platform === "youtube" ? "yt" : ""}`}>
          {post.slides.slice(0, post.platform === "youtube" ? 2 : 4).map((_, i) => (
            // eslint-disable-next-line @next/next/no-img-element
            <img key={i} src={`/api/card/${post.id}/${i}?u=${encodeURIComponent(post.updated_at)}`} alt="" loading="lazy" />
          ))}
        </div>
      )}
      <div className="post-foot">
        {(writer || reviewer) && post.content && (
          <span className="post-team">
            {writer && <Avatar sender={writer} members={members} size={24} />}
            {reviewer && <Avatar sender={reviewer} members={members} size={24} />}
          </span>
        )}
        <span className="post-meta">
          {post.review_score != null ? `검수 ${post.review_score}점` : STATUS_SUB_LABEL[post.status]} · {ago(post.updated_at)}
        </span>
        {children && (
          <span className="post-actions" onClick={(e) => e.stopPropagation()}>
            {children}
          </span>
        )}
      </div>
    </article>
  );
}

export default function Dashboard({ state, tab, setTab, todoCount, onOpen, onAction }: Props) {
  const [sf, setSf] = useState<"all" | StatusGroup>("all");
  const [pf, setPf] = useState<"all" | Platform>("all");
  const posts = state.posts;

  const byPlat = pf === "all" ? posts : posts.filter((p) => p.platform === pf);
  const byStatus = (k: "all" | StatusGroup) => (k === "all" ? byPlat : byPlat.filter((p) => statusGroup(p.status) === k));
  const list = byStatus(sf);

  const pending = posts.filter((p) => p.status === "pending_approval");
  const manual = posts.filter((p) => p.status === "approved" && p.publish_error);

  const reject = (p: Post) => {
    const fb = prompt("반려 사유 / 수정 요청을 적어 주세요 (작가 AI에게 전달돼요)");
    if (fb !== null) onAction(p.id, "reject", { feedback: fb });
  };

  return (
    <div className="dash">
      <div className="big-tabs" role="tablist" aria-label="보기">
        <button role="tab" aria-selected={tab === "list"} className={tab === "list" ? "on" : ""} onClick={() => setTab("list")}>
          발행 목록
        </button>
        <button role="tab" aria-selected={tab === "todo"} className={tab === "todo" ? "on" : ""} onClick={() => setTab("todo")}>
          대표 할 일 {todoCount > 0 && <em className="px-badge">{todoCount}</em>}
        </button>
      </div>

      {tab === "list" ? (
        <>
          <div className="plat-row" role="group" aria-label="플랫폼">
            {PLATFORMS.map((p) => (
              <button key={p} className={`plat-btn ${pf === p ? "on" : ""}`} aria-pressed={pf === p} onClick={() => setPf(pf === p ? "all" : p)}>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={PLATFORM_LOGO[p]} alt="" />
                <span>{PLATFORM_LABEL[p]}</span>
                <small>{posts.filter((x) => x.platform === p).length}</small>
              </button>
            ))}
          </div>

          <div className="stat-row" role="group" aria-label="상태">
            {STATUS_FILTERS.map((f) => (
              <button key={f.key} className={`stat ${sf === f.key ? "on" : ""} ${f.key === "pending" ? "hot" : ""}`} aria-pressed={sf === f.key} onClick={() => setSf(f.key)}>
                <b>{byStatus(f.key).length}</b>
                <span>{f.label}</span>
              </button>
            ))}
          </div>

          <div className="post-list">
            {list.length === 0 && (
              <div className="empty">
                <span className="empty-title">NO POSTS YET</span>
                톡방에서 <b>콘텐츠 제작</b>으로 지시하면 여기에 쌓여요.
              </div>
            )}
            {list.map((p) => (
              <PostCard key={p.id} post={p} state={state} onOpen={onOpen}>
                {p.status === "pending_approval" && (
                  <button className="btn-approve" onClick={() => onAction(p.id, "approve")}>
                    승인
                  </button>
                )}
              </PostCard>
            ))}
          </div>
        </>
      ) : (
        <div className="post-list">
          {todoCount === 0 && (
            <div className="empty">
              <span className="empty-title">ALL CLEAR</span>
              지금은 대표님이 하실 일이 없어요.
            </div>
          )}
          {pending.length > 0 && <h3 className="sec">승인 대기 {pending.length}</h3>}
          {pending.map((p) => (
            <PostCard key={p.id} post={p} state={state} onOpen={onOpen}>
              <button className="btn-reject" onClick={() => reject(p)}>
                반려
              </button>
              <button className="btn-approve" onClick={() => onAction(p.id, "approve")}>
                승인
              </button>
            </PostCard>
          ))}
          {manual.length > 0 && <h3 className="sec">직접 올려야 하는 글 {manual.length}</h3>}
          {manual.map((p) => (
            <PostCard key={p.id} post={p} state={state} onOpen={onOpen}>
              <button className="btn-approve" onClick={() => onOpen(p.id)}>
                복사 · 올리기
              </button>
            </PostCard>
          ))}
        </div>
      )}
    </div>
  );
}
