"use client";

import { useState } from "react";
import { Platform, PLATFORM_LABEL, PLATFORM_LOGO, Post, STATUS_SUB_LABEL } from "@/lib/types";
import type { AppState } from "./App";

interface Props {
  post: Post;
  state: AppState;
  onClose: () => void;
  onAction: (id: string, action: string, extra?: Record<string, unknown>) => void;
  toast: (t: string) => void;
}

const WRITE_URL: Record<Platform, string> = {
  naver: "https://blog.naver.com/GoBlogWrite.naver",
  youtube: "https://studio.youtube.com/",
  instagram: "https://www.instagram.com/",
  threads: "https://www.threads.com/",
};

export default function PostModal({ post, onClose, onAction, toast }: Props) {
  const [edit, setEdit] = useState(false);
  const [title, setTitle] = useState(post.title);
  const [content, setContent] = useState(post.content);
  const [tags, setTags] = useState(post.hashtags.join(" "));
  const [url, setUrl] = useState("");

  const full = post.hashtags.length ? `${post.content}\n\n${post.hashtags.join(" ")}` : post.content;
  const working = ["drafting", "writing", "reviewing", "checking", "designing", "painting", "publishing"].includes(post.status);

  async function copy(text: string, what: string) {
    try {
      await navigator.clipboard.writeText(text);
      toast(`${what} 복사했어요`);
    } catch {
      toast("복사 실패 — 직접 선택해서 복사해 주세요");
    }
  }

  return (
    <div className="modal-back" onClick={onClose}>
      <div className="modal" onClick={(e) => e.stopPropagation()}>
        <div className="modal-head">
          <span className={`plat-chip plat-${post.platform}`}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={PLATFORM_LOGO[post.platform]} alt="" /> {PLATFORM_LABEL[post.platform]}
          </span>
          <span className="status-chip">{STATUS_SUB_LABEL[post.status]}</span>
          <button className="close" onClick={onClose} aria-label="닫기">
            ✕
          </button>
        </div>

        <div className="modal-body">
          {edit ? (
            <>
              <input className="edit-title" value={title} onChange={(e) => setTitle(e.target.value)} />
              <textarea className="edit-content" value={content} onChange={(e) => setContent(e.target.value)} />
              <input className="edit-tags" value={tags} onChange={(e) => setTags(e.target.value)} placeholder="#해시태그" />
            </>
          ) : (
            <>
              <h2 className="m-title">{post.title}</h2>
              {post.review_score != null && (
                <div className="review-box">
                  🔍 검수 {post.review_score}점{post.revision_count > 0 && ` · 수정 ${post.revision_count}회`}
                  {post.review_notes && <div className="review-notes">{post.review_notes}</div>}
                </div>
              )}
              {post.publish_error && <div className="error-box">{post.publish_error}</div>}
              {post.published_url && (
                <a className="pub-link" href={post.published_url} target="_blank" rel="noreferrer">
                  발행된 글 보기
                </a>
              )}
              {post.slides.length > 0 && (
                <div className="slides">
                  {post.slides.map((_, i) => (
                    <a key={i} href={`/api/card/${post.id}/${i}`} target="_blank" rel="noreferrer">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src={`/api/card/${post.id}/${i}?u=${encodeURIComponent(post.updated_at)}`} alt={`카드 ${i + 1}`} loading="lazy" />
                    </a>
                  ))}
                </div>
              )}
              <div className="m-content">{post.content || (working ? "김작가가 작성 중이에요…" : "")}</div>
              {post.hashtags.length > 0 && <div className="m-tags">{post.hashtags.join(" ")}</div>}
              <details className="brief">
                <summary>오팀장의 작업 지시 보기</summary>
                <div>{post.brief}</div>
              </details>
            </>
          )}
        </div>

        <div className="modal-foot">
          {edit ? (
            <>
              <button
                className="btn-approve"
                onClick={() => {
                  onAction(post.id, "edit", { title, content, hashtags: tags.match(/#[^\s#]+/g) ?? [] });
                  setEdit(false);
                }}
              >
                저장
              </button>
              <button onClick={() => setEdit(false)}>취소</button>
            </>
          ) : (
            <>
              {post.status === "pending_approval" && (
                <>
                  <button className="btn-approve" onClick={() => onAction(post.id, "approve")}>
                    승인하고 발행
                  </button>
                  <button
                    className="btn-reject"
                    onClick={() => {
                      const fb = prompt("반려 사유 / 수정 요청 (김작가에게 전달돼요)");
                      if (fb !== null) onAction(post.id, "reject", { feedback: fb });
                    }}
                  >
                    반려
                  </button>
                </>
              )}
              {post.content && (
                <>
                  <button onClick={() => copy(post.title, "제목")}>제목 복사</button>
                  <button onClick={() => copy(full, "본문+태그")}>본문 복사</button>
                </>
              )}
              {post.status === "approved" && post.publish_error && (
                <>
                  <a className="btn" href={WRITE_URL[post.platform]} target="_blank" rel="noreferrer">
                    {PLATFORM_LABEL[post.platform]} 글쓰기 열기
                  </a>
                  <div className="manual-done">
                    <input value={url} onChange={(e) => setUrl(e.target.value)} placeholder="발행한 글 주소(선택)" />
                    <button className="btn-approve" onClick={() => onAction(post.id, "mark_published", { url })}>
                      발행했어요
                    </button>
                  </div>
                  <button onClick={() => onAction(post.id, "retry_publish")}>자동발행 재시도</button>
                </>
              )}
              {!working && post.content && <button onClick={() => setEdit(true)}>직접 수정</button>}
              <button
                className="btn-danger"
                onClick={() => {
                  if (confirm("이 글을 삭제할까요?")) onAction(post.id, "delete");
                }}
              >
                삭제
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
