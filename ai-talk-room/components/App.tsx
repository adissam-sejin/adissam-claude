"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Member, Message, Platform, Post, ProviderId, Role, RoomMode, Sender, Settings } from "@/lib/types";
import Chat from "./Chat";
import Dashboard from "./Dashboard";
import PostModal from "./PostModal";
import SettingsModal from "./SettingsModal";
import MembersModal from "./MembersModal";
import { IcChat, IcCrown, IcGear, IcList, IcUsers } from "./Icons";

function BrandMark({ size = 34 }: { size?: number }) {
  return (
    <span className="brand-mark" style={{ width: size, height: size }}>
      <IcChat size={Math.round(size * 0.53)} color="#FFFFFF" accent="#E1251A" />
    </span>
  );
}

export interface Integrations {
  supabase: boolean;
  threads: boolean;
  instagram: boolean;
  kakao: boolean;
  kakao_linked: boolean;
  webhook: boolean;
  password: boolean;
}

export interface AppState {
  posts: Post[];
  messages: Message[];
  settings: Settings & { members: Member[]; roles: Partial<Record<Role, string>>; max_turns: number; room_mode: RoomMode };
  providers: Record<ProviderId, "direct" | "openrouter" | null>;
  integrations: Integrations;
  storage: "supabase" | "file";
  ephemeral: boolean;
  demo: boolean;
  claude_default: string;
  work: boolean;
  bridge: { github: boolean; drive: boolean; issue_url: string; last_sync: string | null; last_error: string };
  keys_set: Record<string, boolean>;
  keys_from_env: Record<string, boolean>;
}

export default function App() {
  const [state, setState] = useState<AppState | null>(null);
  const [streaming, setStreaming] = useState<Message | null>(null);
  const [typing, setTyping] = useState<Sender | null>(null);
  const [auto, setAuto] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [toast, setToast] = useState("");
  const [openPost, setOpenPost] = useState<string | null>(null);
  const [showSettings, setShowSettings] = useState(false);
  const [showMembers, setShowMembers] = useState(false);
  const [sendMode, setSendMode] = useState<"chat" | "task">("chat");
  const [mobileTab, setMobileTab] = useState<"chat" | "list" | "todo">("chat");
  const [draft, setDraft] = useState("");
  const [dashTab, setDashTab] = useState<"list" | "todo">("list");

  const autoRef = useRef(auto);
  autoRef.current = auto;
  const running = useRef(false);
  const errorRef = useRef(error);
  errorRef.current = error;


  const refresh = useCallback(async () => {
    const r = await fetch("/api/state", { cache: "no-store" });
    if (r.status === 401) {
      location.href = "/login";
      return null;
    }
    const j = (await r.json()) as AppState;
    setState(j);
    return j;
  }, []);

  const showToast = (t: string) => {
    setToast(t);
    setTimeout(() => setToast(""), 2500);
  };

  /** 에이전트 한 턴 실행 (NDJSON 스트림 수신) */
  const stepOnce = useCallback(async (): Promise<"idle" | "error" | "ok"> => {
    const res = await fetch("/api/step", { method: "POST" });
    if (!res.ok || !res.body) {
      setError(res.status === 401 ? "로그인이 필요해요" : `서버 오류(${res.status})`);
      return "error";
    }
    const reader = res.body.getReader();
    const dec = new TextDecoder();
    let buf = "";
    let result: "idle" | "error" | "ok" = "ok";
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      buf += dec.decode(value, { stream: true });
      let nl: number;
      while ((nl = buf.indexOf("\n")) >= 0) {
        const line = buf.slice(0, nl).trim();
        buf = buf.slice(nl + 1);
        if (!line) continue;
        const e = JSON.parse(line);
        if (e.type === "message") {
          setTyping(null);
          setStreaming((s) => (s && s.id === e.message.id ? null : s));
          setState((st) => (st && !st.messages.some((m) => m.id === e.message.id) ? { ...st, messages: [...st.messages, e.message] } : st));
        } else if (e.type === "stream_start") {
          setTyping(null);
          setStreaming(e.message);
        } else if (e.type === "delta") {
          setStreaming((s) => (s && s.id === e.id ? { ...s, text: s.text + e.text } : s));
        } else if (e.type === "typing") {
          setTyping(e.sender);
        } else if (e.type === "changed") {
          refresh();
        } else if (e.type === "idle") {
          result = "idle";
        } else if (e.type === "error") {
          setError(e.error);
          result = "error";
        }
      }
    }
    setTyping(null);
    return result;
  }, [refresh]);

  const pump = useCallback(async () => {
    if (running.current || !autoRef.current) return;
    running.current = true;
    setBusy(true);
    setError("");
    try {
      for (let i = 0; i < 60 && autoRef.current; i++) {
        const r = await stepOnce();
        if (r !== "ok") break;
      }
    } catch (e) {
      setError(String(e));
    } finally {
      running.current = false;
      setBusy(false);
      setStreaming(null);
      refresh();
    }
  }, [stepOnce, refresh]);

  // 첫 로딩 + 주기적 동기화(다른 기기에서 보낸 메시지/승인 반영)
  useEffect(() => {
    let alive = true;
    const tick = async () => {
      if (running.current) return;
      const s = await refresh();
      if (alive && s && s.work && autoRef.current && !errorRef.current) pump();
    };
    tick();
    const t = setInterval(tick, 5000);
    const q = new URLSearchParams(location.search).get("kakao");
    if (q) {
      showToast(q === "ok" ? "카카오톡 알림이 연결됐어요 🔔" : "카카오 연결에 실패했어요");
      history.replaceState(null, "", "/");
    }
    return () => {
      alive = false;
      clearInterval(t);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function control(action: "continue" | "stop") {
    const r = await fetch("/api/control", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action }) });
    const j = await r.json();
    if (j.message) setState((st) => (st ? { ...st, messages: [...st.messages, j.message] } : st));
    if (action === "continue") {
      setError("");
      errorRef.current = "";
      if (!autoRef.current) {
        setAuto(true);
        autoRef.current = true;
      }
      pump();
    }
  }

  async function setRoomMode(room_mode: RoomMode) {
    setState((st) => (st ? { ...st, settings: { ...st.settings, room_mode } } : st));
    await fetch("/api/members", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ room_mode }) });
    showToast(`대화 방식: ${{ free: "자유대화", debate: "토론", brainstorm: "브레인스토밍", work: "작업분담" }[room_mode]}`);
  }

  async function send(text: string, mode: "chat" | "task" = "chat") {
    const t = text.trim();
    if (!t) return;
    setDraft("");
    const r = await fetch("/api/chat", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ text: t, mode }) });
    const j = await r.json();
    if (j.message) setState((st) => (st ? { ...st, messages: [...st.messages, j.message] } : st));
    setError("");
    errorRef.current = "";
    pump();
  }

  async function postAction(id: string, action: string, extra: Record<string, unknown> = {}) {
    const r = await fetch(`/api/posts/${id}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action, ...extra }),
    });
    const j = await r.json();
    if (!r.ok) showToast(j.error || "실패");
    else {
      const msg: Record<string, string> = {
        approve: "승인했어요! 발행봇이 올릴게요 🚀",
        reject: "반려했어요. 김작가가 수정할게요",
        mark_published: "발행완료로 옮겼어요",
        delete: "삭제했어요",
        edit: "저장했어요",
        retry_publish: "발행을 다시 시도할게요",
      };
      showToast(msg[action] || "완료");
    }
    if (action === "delete") setOpenPost(null);
    setError("");
    errorRef.current = "";
    await refresh();
    pump();
  }

  function quickRequest(p: Platform) {
    const label = { naver: "네이버", youtube: "유튜브", instagram: "인스타", threads: "스레드" }[p];
    setDraft(`[${label}] `);
    setSendMode("task");
    setMobileTab("chat");
    setTimeout(() => document.getElementById("chat-input")?.focus(), 50);
  }

  if (!state) {
    return (
      <div className="loading">
        <BrandMark size={48} />
        <span className="loading-text">LOADING OFFICE…</span>
      </div>
    );
  }

  const pendingCount = state.posts.filter((p) => p.status === "pending_approval").length;
  const manualCount = state.posts.filter((p) => p.status === "approved" && p.publish_error).length;
  const todoCount = pendingCount + manualCount;
  const current = openPost ? state.posts.find((p) => p.id === openPost) ?? null : null;

  return (
    <div className="app">
      <header className="topbar">
        <div className="brand">
          <BrandMark />
          <span className="brand-text">
            <small>ADISSAM&apos;S</small>
            <b>AI Talk</b>
          </span>
          {state.demo && <span className="badge-demo">DEMO</span>}
        </div>
        <div className="topbar-right">
          <label className="auto-toggle" title="AI들이 알아서 다음 작업을 이어갑니다">
            <input
              type="checkbox"
              checked={auto}
              onChange={(e) => {
                setAuto(e.target.checked);
                autoRef.current = e.target.checked;
                if (e.target.checked) {
                  setError("");
                  errorRef.current = "";
                  pump();
                }
              }}
            />
            <span className="auto-pill">{auto ? "AUTO ON" : "AUTO OFF"}</span>
          </label>
          <button className="icon-btn" onClick={() => setShowMembers(true)} aria-label="AI 멤버">
            <IcUsers size={18} color="#FFFFFF" />
          </button>
          <button className="icon-btn" onClick={() => setShowSettings(true)} aria-label="설정">
            <IcGear size={18} color="#FFFFFF" />
          </button>
        </div>
      </header>

      {state.ephemeral && (
        <div className="warn">지금은 임시 저장소라 서버가 재시작되면 기록이 사라져요.</div>
      )}

      <div className={`layout tab-${mobileTab}`}>
        <section className="pane pane-dash">
          <Dashboard
            state={state}
            tab={mobileTab === "todo" ? "todo" : mobileTab === "list" ? "list" : dashTab}
            setTab={(t) => {
              setDashTab(t);
              if (mobileTab !== "chat") setMobileTab(t);
            }}
            todoCount={todoCount}
            onOpen={setOpenPost}
            onQuick={quickRequest}
            onAction={postAction}
          />
        </section>
        <section className="pane pane-chat">
          <Chat
            state={state}
            streaming={streaming}
            typing={typing}
            busy={busy}
            error={error}
            draft={draft}
            setDraft={setDraft}
            onSend={send}
            onControl={control}
            onMembers={() => setShowMembers(true)}
            onRoomMode={setRoomMode}
            sendMode={sendMode}
            setSendMode={setSendMode}
            onOpen={setOpenPost}
            onAction={postAction}
            onRetry={() => {
              setError("");
              errorRef.current = "";
              setAuto(true);
              autoRef.current = true;
              pump();
            }}
          />
        </section>
      </div>

      <nav className="bottom-nav">
        <button className={mobileTab === "chat" ? "on" : ""} onClick={() => setMobileTab("chat")}>
          <IcChat size={22} color={mobileTab === "chat" ? "#E1251A" : "#ABA9A9"} />
          톡방
        </button>
        <button className={mobileTab === "list" ? "on" : ""} onClick={() => setMobileTab("list")}>
          <IcList size={22} color={mobileTab === "list" ? "#E1251A" : "#ABA9A9"} accent={mobileTab === "list" ? "#FFFFFF" : "#2B2A2A"} />
          발행 목록
        </button>
        <button className={mobileTab === "todo" ? "on" : ""} onClick={() => setMobileTab("todo")}>
          <IcCrown size={22} color={mobileTab === "todo" ? "#FFBF00" : "#ABA9A9"} />
          대표 할 일{todoCount > 0 && <em className="px-badge nav">{todoCount}</em>}
        </button>
      </nav>

      {current && <PostModal post={current} state={state} onClose={() => setOpenPost(null)} onAction={postAction} toast={showToast} />}
      {showSettings && (
        <SettingsModal
          state={state}
          onClose={() => setShowSettings(false)}
          onSaved={() => {
            refresh();
            showToast("저장했어요");
          }}
          toast={showToast}
        />
      )}
      {showMembers && (
        <MembersModal
          state={state}
          onClose={() => setShowMembers(false)}
          onSaved={() => {
            refresh();
            showToast("멤버 설정을 저장했어요");
          }}
          toast={showToast}
        />
      )}
      {toast && <div className="toast">{toast}</div>}
    </div>
  );
}
