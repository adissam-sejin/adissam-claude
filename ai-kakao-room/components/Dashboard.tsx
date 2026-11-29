"use client";

import { useState } from "react";
import { Platform, PLATFORM_EMOJI, PLATFORM_LABEL, Post, STATUS_SUB_LABEL, statusGroup, StatusGroup } from "@/lib/types";
import type { AppState } from "./App";

interface Props {
  state: AppState;
  tab: "list" | "todo";
  setTab: (t: "list" | "todo") => void;
  todoCount: number;
  onOpen: (id: string) => void;
  onQuick: (p: Platform) => void;
  onAction: (id: string, action: string, extra?: Record<string, unknown>) => void;
}

const PLATFORMS: Platform[] = ["naver", "tistory", "instagram", "threads"];
const STATUS_FILTERS: { key: "all" | StatusGroup; label: string; emoji: string }[] = [
  { key: "all", label: "전체", emoji: "📋" },
  { key: "reviewing", label: "검수중", emoji: "🔍" },
  { key: "pending", label: "승인대기", emoji: "👑" },
  { key: "approved", label: "승인완료", emoji: "✅" },
  { key: "published", label: "발행완료", emoji: "🚀" },
];

function ago(iso: string) {
  const s = (Date.now() - new Date(iso).getTime()) / 1000;
  if (s < 60) return "방금";
  if (s < 3600) return `${Math.floor(s / 60)}분 전`;
  if (s < 86400) return `${Math.floor(s / 3600)}시간 전`;
  return `${Math.floor(s / 86400)}일 전`;
}

export function PostCard({ post, onOpen, children }: { post: Post; onOpen: (id: string) => void; children?: React.ReactNode }) {
  const g = statusGroup(post.status);
  return (
    <div className={`post-card plat-${post.platform}`} onClick={() => onOpen(post.id)}>
      <div className="post-top">
        <span className={`plat-chip plat-${post.platform}`}>
          {PLATFORM_EMOJI[post.platform]} {PLATFORM_LABEL[post.platform]}
        </span>
        <span className={`status-chip st-${g}`}>
          {post.status === "approved" && post.publish_error ? "직접 발행 필요" : STATUS_SUB_LABEL[post.status]}
        </span>
        {post.review_score != null && <span className="score">검수 {post.review_score}점</span>}
        <span className="ago">{ago(post.updated_at)}</span>
      </div>
      <div className="post-title">{post.title}</div>
      {post.content && <div className="post-preview">{post.content.slice(0, 120)}</div>}
      {children && (
        <div className="post-actions" onClick={(e) => e.stopPropagation()}>
          {children}
        </div>
      )}
    </div>
  );
}

export default function Dashboard({ state, tab, setTab, todoCount, onOpen, onQuick, onAction }: Props) {
  const [sf, setSf] = useState<"all" | StatusGroup>("all");
  const [pf, setPf] = useState<"all" | Platform>("all");
  const posts = state.posts;

  const byStatus = (k: "all" | StatusGroup) => (k === "all" ? posts : posts.filter((p) => statusGroup(p.status) === k));
  const base = byStatus(sf);
  const list = pf === "all" ? base : base.filter((p) => p.platform === pf);

  const pending = posts.filter((p) => p.status === "pending_approval");
  const manual = posts.filter((p) => p.status === "approved" && p.publish_error);

  return (
    <div className="dash">
      <div className="big-tabs">
        <button className={tab === "list" ? "on" : ""} onClick={() => setTab("list")}>
          📋 발행 목록
        </button>
        <button className={tab === "todo" ? "on" : ""} onClick={() => setTab("todo")}>
          👑 대표 할 일 {todoCount > 0 && <em className="red-badge">{todoCount}</em>}
        </button>
      </div>

      <div className="plat-row">
        {PLATFORMS.map((p) => (
          <button key={p} className={`plat-btn plat-${p}`} onClick={() => onQuick(p)} title={`${PLATFORM_LABEL[p]} 글 요청하기`}>
            {PLATFORM_EMOJI[p]} {PLATFORM_LABEL[p]}
          </button>
        ))}
      </div>

      <div className="divider" />

      {tab === "list" ? (
        <>
          <div className="filter-row">
            {STATUS_FILTERS.map((f) => (
              <button key={f.key} className={`filter ${sf === f.key ? "on" : ""}`} onClick={() => setSf(f.key)}>
                <span className="f-emoji">{f.emoji}</span>
                <span className="f-label">{f.label}</span>
                <span className="f-count">{byStatus(f.key).length}</span>
              </button>
            ))}
          </div>
          <div className="filter-row">
            <button className={`filter ${pf === "all" ? "on" : ""}`} onClick={() => setPf("all")}>
              <span className="f-emoji">🗂️</span>
              <span className="f-label">전체</span>
              <span className="f-count">{base.length}</span>
            </button>
            {PLATFORMS.map((p) => (
              <button key={p} className={`filter ${pf === p ? "on" : ""}`} onClick={() => setPf(p)}>
                <span className="f-emoji">{PLATFORM_EMOJI[p]}</span>
                <span className="f-label">{PLATFORM_LABEL[p]}</span>
                <span className="f-count">{base.filter((x) => x.platform === p).length}</span>
              </button>
            ))}
          </div>
          <div className="post-list">
            {list.length === 0 && <div className="empty">아직 글이 없어요. 카톡방에서 팀에게 지시해 보세요 💬</div>}
            {list.map((p) => (
              <PostCard key={p.id} post={p} onOpen={onOpen} />
            ))}
          </div>
        </>
      ) : (
        <div className="post-list">
          {todoCount === 0 && <div className="empty">지금은 대표님이 하실 일이 없어요 🎉</div>}
          {pending.length > 0 && <h3 className="sec">👑 승인 대기 {pending.length}</h3>}
          {pending.map((p) => (
            <PostCard key={p.id} post={p} onOpen={onOpen}>
              <button className="btn-approve" onClick={() => onAction(p.id, "approve")}>
                ✅ 승인
              </button>
              <button
                className="btn-reject"
                onClick={() => {
                  const fb = prompt("반려 사유 / 수정 요청을 적어 주세요 (김작가에게 전달돼요)");
                  if (fb !== null) onAction(p.id, "reject", { feedback: fb });
                }}
              >
                ↩️ 반려
              </button>
              <button onClick={() => onOpen(p.id)}>원고 보기</button>
            </PostCard>
          ))}
          {manual.length > 0 && <h3 className="sec">📋 직접 올려야 하는 글 {manual.length}</h3>}
          {manual.map((p) => (
            <PostCard key={p.id} post={p} onOpen={onOpen}>
              <button className="btn-approve" onClick={() => onOpen(p.id)}>
                📋 복사 / 발행하기
              </button>
            </PostCard>
          ))}
        </div>
      )}
    </div>
  );
}
