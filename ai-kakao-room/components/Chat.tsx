"use client";

import { Fragment, useEffect, useRef } from "react";
import { AGENTS } from "@/lib/agents";
import { Message, PLATFORM_EMOJI, PLATFORM_LABEL, Sender } from "@/lib/types";
import type { AppState } from "./App";

interface Props {
  state: AppState;
  streaming: Message | null;
  typing: Sender | null;
  busy: boolean;
  error: string;
  draft: string;
  setDraft: (s: string) => void;
  onSend: (t: string) => void;
  onOpen: (id: string) => void;
  onAction: (id: string, action: string, extra?: Record<string, unknown>) => void;
  onRetry: () => void;
}

const SUGGESTIONS = [
  "이번 주 신제품 출시 소식, 네이버랑 인스타용으로 써줘",
  "연말 이벤트 홍보글 스레드에 올릴 거 3개만",
  "우리 서비스 소개글 티스토리용으로 정리해줘",
];

function time(iso: string) {
  const d = new Date(iso);
  const h = d.getHours();
  return `${h < 12 ? "오전" : "오후"} ${((h + 11) % 12) + 1}:${String(d.getMinutes()).padStart(2, "0")}`;
}

function dayLabel(iso: string) {
  const d = new Date(iso);
  return `${d.getFullYear()}년 ${d.getMonth() + 1}월 ${d.getDate()}일 ${"일월화수목금토"[d.getDay()]}요일`;
}

function Linkify({ text }: { text: string }) {
  const parts = text.split(/(https?:\/\/[^\s]+|@[가-힣A-Za-z]+)/g);
  return (
    <>
      {parts.map((p, i) =>
        /^https?:\/\//.test(p) ? (
          <a key={i} href={p} target="_blank" rel="noreferrer">
            {p}
          </a>
        ) : /^@/.test(p) ? (
          <b key={i} className="mention">
            {p}
          </b>
        ) : (
          <Fragment key={i}>{p}</Fragment>
        ),
      )}
    </>
  );
}

function cleanStream(t: string) {
  return t.replace(/^\s*제목\s*[:：]\s*/, "📝 ").replace(/\n-{3,}\n?/g, "\n\n");
}

function Avatar({ sender }: { sender: Sender }) {
  const a = (AGENTS as Record<string, { emoji: string; color: string }>)[sender];
  return (
    <div className="avatar" style={{ background: a?.color ?? "#999" }}>
      {a?.emoji ?? "🤖"}
    </div>
  );
}

export default function Chat(props: Props) {
  const { state, streaming, typing, busy, error, draft, setDraft, onSend, onOpen, onAction, onRetry } = props;
  const listRef = useRef<HTMLDivElement>(null);
  const stick = useRef(true);
  const msgs = streaming ? [...state.messages, streaming] : state.messages;

  const innerRef = useRef<HTMLDivElement>(null);
  const programmatic = useRef(false);
  const toBottom = () => {
    const el = listRef.current;
    if (el && stick.current) {
      programmatic.current = true;
      el.scrollTop = el.scrollHeight;
    }
  };
  useEffect(toBottom, [msgs.length, streaming?.text, typing, error]);
  // 이미지 로딩 등으로 높이가 바뀌어도 맨 아래 유지
  useEffect(() => {
    if (!innerRef.current) return;
    const ro = new ResizeObserver(toBottom);
    ro.observe(innerRef.current);
    return () => ro.disconnect();
  }, []);

  const postById = (id: string | null) => (id ? state.posts.find((p) => p.id === id) : undefined);

  return (
    <div className="chat">
      <div className="chat-head">
        <div className="chat-title">
          AI 콘텐츠팀 <span className="cnt">6</span>
        </div>
        <div className="members">
          {Object.entries(AGENTS).map(([k, a]) => (
            <span key={k} className="member" title={`${a.name} · ${a.role}`} style={{ background: a.color }}>
              {a.emoji}
            </span>
          ))}
        </div>
      </div>

      <div
        className="chat-list"
        ref={listRef}
        onScroll={(e) => {
          if (programmatic.current) {
            programmatic.current = false;
            return;
          }
          const el = e.currentTarget;
          stick.current = el.scrollHeight - el.scrollTop - el.clientHeight < 80;
        }}
      >
        <div className="chat-inner" ref={innerRef}>
        {msgs.length === 0 && (
          <div className="empty-chat">
            <div className="empty-emoji">👋</div>
            <p>
              대표님, 무엇을 만들까요?
              <br />
              지시만 하시면 AI 팀원들이 서로 대화하면서
              <br />
              작성 → 검수 → 디자인 → 승인요청 → 발행까지 진행해요.
            </p>
            <div className="suggest">
              {SUGGESTIONS.map((s) => (
                <button key={s} onClick={() => onSend(s)}>
                  {s}
                </button>
              ))}
            </div>
          </div>
        )}

        {msgs.map((m, i) => {
          const prev = msgs[i - 1];
          const newDay = !prev || new Date(prev.created_at).toDateString() !== new Date(m.created_at).toDateString();
          const sameSender = prev && !newDay && prev.sender === m.sender && m.sender !== "system";
          const post = postById(m.post_id);
          const isStreaming = streaming?.id === m.id;

          let content: React.ReactNode;
          if (m.sender === "system") {
            content = (
              <div className="sys">
                <span>
                  <Linkify text={m.text} />
                </span>
                {m.kind === "approval" && post?.status === "pending_approval" && (
                  <div className="sys-actions">
                    <button className="btn-approve" onClick={() => onAction(post.id, "approve")}>
                      ✅ 승인
                    </button>
                    <button onClick={() => onOpen(post.id)}>원고 보기</button>
                  </div>
                )}
              </div>
            );
            return (
              <Fragment key={m.id}>
                {newDay && <div className="day">{dayLabel(m.created_at)}</div>}
                {content}
              </Fragment>
            );
          }

          if (m.sender === "ceo") {
            return (
              <Fragment key={m.id}>
                {newDay && <div className="day">{dayLabel(m.created_at)}</div>}
                <div className="row me">
                  <span className="meta">
                    {m.state === "pending" && <em className="unread">1</em>}
                    {time(m.created_at)}
                  </span>
                  <div className="bubble yellow">
                    <Linkify text={m.text} />
                  </div>
                </div>
              </Fragment>
            );
          }

          const agent = (AGENTS as Record<string, { name: string }>)[m.sender];
          if (m.kind === "draft") {
            const plat = post?.platform;
            content = (
              <div className={`bubble card ${isStreaming ? "streaming" : ""}`}>
                <div className="card-head">
                  {plat ? `${PLATFORM_EMOJI[plat]} ${PLATFORM_LABEL[plat]} 원고` : "📝 원고"}
                  {isStreaming && <span className="writing">작성중…</span>}
                </div>
                <div className="card-body">{isStreaming ? cleanStream(m.text).slice(-900) : m.text}</div>
                {post && !isStreaming && (
                  <button className="card-btn" onClick={() => onOpen(post.id)}>
                    전체 보기 ›
                  </button>
                )}
              </div>
            );
          } else if (m.kind === "design" && post) {
            content = (
              <div className="bubble card">
                <div className="card-head">🎨 카드뉴스 {post.slides.length}장</div>
                <div className="thumbs" onClick={() => onOpen(post.id)}>
                  {post.slides.slice(0, 4).map((_, idx) => (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img key={idx} src={`/api/card/${post.id}/${idx}?u=${encodeURIComponent(post.updated_at)}`} alt="" loading="lazy" />
                  ))}
                </div>
                <div className="card-body small">
                  <Linkify text={m.text} />
                </div>
              </div>
            );
          } else {
            content = (
              <div className={`bubble ${m.kind === "review" ? "review" : ""}`}>
                <Linkify text={m.text} />
                {m.kind === "published" && post && post.status === "approved" && post.publish_error && (
                  <div className="inline-actions">
                    <button onClick={() => onOpen(post.id)}>📋 복사하고 직접 올리기</button>
                  </div>
                )}
              </div>
            );
          }

          return (
            <Fragment key={m.id}>
              {newDay && <div className="day">{dayLabel(m.created_at)}</div>}
              <div className={`row other ${sameSender ? "cont" : ""}`}>
                {sameSender ? <div className="avatar-space" /> : <Avatar sender={m.sender} />}
                <div className="col">
                  {!sameSender && <div className="name">{agent?.name ?? m.sender}</div>}
                  <div className="bubble-line">
                    {content}
                    {!isStreaming && <span className="meta">{time(m.created_at)}</span>}
                  </div>
                </div>
              </div>
            </Fragment>
          );
        })}

        {typing && (
          <div className="row other">
            <Avatar sender={typing} />
            <div className="col">
              <div className="name">{(AGENTS as Record<string, { name: string }>)[typing]?.name}</div>
              <div className="bubble typing">
                <i />
                <i />
                <i />
              </div>
            </div>
          </div>
        )}
        {error && (
          <div className="sys err">
            <span>⚠️ {error}</span>
            <div className="sys-actions">
              <button onClick={onRetry}>다시 시도</button>
            </div>
          </div>
        )}
        </div>
      </div>

      <form
        className="composer"
        onSubmit={(e) => {
          e.preventDefault();
          onSend(draft);
        }}
      >
        <textarea
          id="chat-input"
          value={draft}
          rows={1}
          placeholder={busy ? "AI 팀원들이 일하는 중… 추가 지시도 가능해요" : "팀에게 지시하기 (예: 크리스마스 이벤트 인스타 글 써줘)"}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
              e.preventDefault();
              onSend(draft);
            }
          }}
        />
        <button type="submit" disabled={!draft.trim()}>
          전송
        </button>
      </form>
    </div>
  );
}
