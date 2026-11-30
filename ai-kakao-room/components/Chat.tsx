"use client";

import { Fragment, useEffect, useRef } from "react";
import { ROOM_MODE_LABEL } from "@/lib/agents";
import { badgeOf, PROVIDERS, ROLE_LABEL } from "@/lib/providers";
import { Member, Message, PLATFORM_EMOJI, PLATFORM_LABEL, RoomMode, Sender } from "@/lib/types";
import type { AppState } from "./App";

interface Props {
  state: AppState;
  streaming: Message | null;
  typing: Sender | null;
  busy: boolean;
  error: string;
  draft: string;
  setDraft: (s: string) => void;
  onSend: (t: string, mode: "chat" | "task") => void;
  onControl: (a: "continue" | "stop") => void;
  onMembers: () => void;
  onRoomMode: (m: RoomMode) => void;
  sendMode: "chat" | "task";
  setSendMode: (m: "chat" | "task") => void;
  onOpen: (id: string) => void;
  onAction: (id: string, action: string, extra?: Record<string, unknown>) => void;
  onRetry: () => void;
}

const SUGGESTIONS: { text: string; mode: "chat" | "task" }[] = [
  { text: "다들 자기소개 한 번씩 해볼래? 어느 회사 AI인지, 뭘 잘하는지!", mode: "chat" },
  { text: "연말 매출 올릴 마케팅 아이디어 각자 하나씩 내고 서로 평가해줘", mode: "chat" },
  { text: "@Claude @Gemini 둘이 요즘 SNS 마케팅 트렌드 토론해 줘", mode: "chat" },
  { text: "연말 할인 이벤트 홍보글 네이버랑 인스타용으로 써줘", mode: "task" },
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

export function memberOf(sender: Sender, members: Member[]) {
  return members.find((m) => m.id === sender);
}

export function Avatar({ sender, members, size }: { sender: Sender; members: Member[]; size?: number }) {
  const m = memberOf(sender, members);
  const style: React.CSSProperties = size ? { width: size, height: size, fontSize: size * 0.38, borderRadius: size * 0.38 } : {};
  if (sender === "publisher")
    return (
      <div className="avatar" style={{ background: "#495057", ...style }}>
        🚀
      </div>
    );
  if (!m)
    return (
      <div className="avatar" style={{ background: sender.startsWith("ext:") ? "#868E96" : "#adb5bd", ...style }}>
        {sender.startsWith("ext:") ? "🔗" : "🤖"}
      </div>
    );
  const p = PROVIDERS[m.provider];
  const b = badgeOf(m);
  return (
    <div className="avatar ai" style={{ background: b.color, ...style }} title={`${m.name} · ${p.company}`}>
      {b.short}
    </div>
  );
}

function displayName(m: Message, members: Member[]) {
  if (m.sender === "publisher") return "발행봇";
  const mem = memberOf(m.sender, members);
  const name = mem?.name ?? (m.sender.startsWith("ext:") ? m.sender.slice(4) : "나간 AI");
  return m.role ? `${name} · ${ROLE_LABEL[m.role]}` : name;
}

export default function Chat(props: Props) {
  const { state, streaming, typing, busy, error, draft, setDraft, onSend, onOpen, onAction, onRetry, onControl, onMembers, onRoomMode, sendMode, setSendMode } = props;
  const members = state.settings.members ?? [];
  const active = members.filter((m) => m.active && (state.demo || state.providers[m.provider]));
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
          AI 단톡방 <span className="cnt">{active.length + 1}</span>
        </div>
        <select className="mode-select" value={state.settings.room_mode ?? "free"} onChange={(e) => onRoomMode(e.target.value as RoomMode)} title="대화 방식">
          {(Object.keys(ROOM_MODE_LABEL) as RoomMode[]).map((k) => (
            <option key={k} value={k}>
              {ROOM_MODE_LABEL[k]}
            </option>
          ))}
        </select>
        <button className="members" onClick={onMembers} title="AI 초대 / 관리">
          {active.slice(0, 6).map((m) => (
            <span key={m.id} className="member" style={{ background: badgeOf(m).color }}>
              {badgeOf(m).short}
            </span>
          ))}
          <span className="member add">＋</span>
        </button>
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
              {active.map((m) => m.name).join(" · ") || "AI"}
              <br />
              여러 회사 AI가 한 방에 모였어요. 말을 걸면 서로 이어받아 대화해요.
              <br />
              <b>@이름</b>으로 특정 AI만 부를 수도 있어요.
            </p>
            <div className="suggest">
              {SUGGESTIONS.map((s) => (
                <button key={s.text} onClick={() => onSend(s.text, s.mode)}>
                  {s.mode === "task" ? "📝 " : "💬 "}
                  {s.text}
                </button>
              ))}
            </div>
          </div>
        )}

        {msgs.map((m, i) => {
          const prev = msgs[i - 1];
          const newDay = !prev || new Date(prev.created_at).toDateString() !== new Date(m.created_at).toDateString();
          const sameSender = prev && !newDay && prev.sender === m.sender && m.sender !== "system" && (prev.role ?? null) === (m.role ?? null);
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
                    {m.source && <span className="src-tag">{m.source === "github" ? "깃허브" : "드라이브"}에서</span>}
                    <Linkify text={m.text} />
                  </div>
                </div>
              </Fragment>
            );
          }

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
                {sameSender ? <div className="avatar-space" /> : <Avatar sender={m.sender} members={members} />}
                <div className="col">
                  {!sameSender && (
                    <div className="name">
                      {displayName(m, members)}
                      {m.source && <span className="src-tag">{m.source === "github" ? "깃허브" : "드라이브"}에서</span>}
                    </div>
                  )}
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
            <Avatar sender={typing} members={members} />
            <div className="col">
              <div className="name">{typing === "publisher" ? "발행봇" : memberOf(typing, members)?.name}</div>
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

      <div className="composer-tools">
        <div className="send-mode">
          <button className={sendMode === "chat" ? "on" : ""} onClick={() => setSendMode("chat")}>
            💬 AI들과 대화
          </button>
          <button className={sendMode === "task" ? "on" : ""} onClick={() => setSendMode("task")}>
            📝 콘텐츠 제작
          </button>
        </div>
        {busy ? (
          <button className="ctl" onClick={() => onControl("stop")}>
            ⏹ 그만
          </button>
        ) : (
          state.messages.some((m) => m.sender !== "ceo" && m.sender !== "system" && !m.role) && (
            <button className="ctl" onClick={() => onControl("continue")}>
              🔁 더 얘기해
            </button>
          )
        )}
      </div>
      <form
        className="composer"
        onSubmit={(e) => {
          e.preventDefault();
          onSend(draft, sendMode);
        }}
      >
        <textarea
          id="chat-input"
          value={draft}
          rows={1}
          placeholder={
            sendMode === "task"
              ? "콘텐츠 지시 (예: 크리스마스 이벤트 인스타 글 써줘)"
              : busy
                ? "AI들이 대화 중… 끼어들어도 돼요"
                : "AI들에게 말 걸기 (@Claude 처럼 특정 AI만 부르기)"
          }
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
              e.preventDefault();
              onSend(draft, sendMode);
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
