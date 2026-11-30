"use client";

import { useEffect, useState } from "react";
import { badgeOf, companyOf, PROVIDER_ORDER, PROVIDERS, ROLE_LABEL } from "@/lib/providers";
import { Member, ProviderId, Role } from "@/lib/types";
import type { AppState } from "./App";
import { Avatar } from "./Chat";

interface Props {
  state: AppState;
  onClose: () => void;
  onSaved: () => void;
  toast: (t: string) => void;
}

const ROLES: Exclude<Role, "publisher">[] = ["pm", "writer", "reviewer", "designer"];

function ModelPicker({ provider, value, onChange, enabled, kind }: { provider: ProviderId; value: string; onChange: (v: string) => void; enabled: boolean; kind?: string }) {
  const [models, setModels] = useState<string[] | null>(null);
  useEffect(() => {
    if (!enabled) return;
    let alive = true;
    fetch(`/api/models?provider=${provider}${kind === "image" ? "&kind=image" : ""}`)
      .then((r) => r.json())
      .then((j) => alive && setModels(j.models ?? []))
      .catch(() => alive && setModels([]));
    return () => {
      alive = false;
    };
  }, [provider, enabled, kind]);
  const listId = `models-${provider}-${kind ?? "chat"}`;
  return (
    <>
      <input
        className="model-input"
        list={listId}
        value={value}
        placeholder={models === null && enabled ? "모델 불러오는 중…" : `비우면 자동 (${models?.[0] ?? "최신 모델"})`}
        onChange={(e) => onChange(e.target.value)}
      />
      <datalist id={listId}>
        {(models ?? []).map((m) => (
          <option key={m} value={m} />
        ))}
      </datalist>
    </>
  );
}

export default function MembersModal({ state, onClose, onSaved, toast }: Props) {
  const [members, setMembers] = useState<Member[]>(state.settings.members ?? []);
  const [roles, setRoles] = useState<Partial<Record<Role, string>>>(state.settings.roles ?? {});
  const [maxTurns, setMaxTurns] = useState(state.settings.max_turns ?? 6);
  const [open, setOpen] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);

  const up = (id: string, patch: Partial<Member>) => setMembers((ms) => ms.map((m) => (m.id === id ? { ...m, ...patch } : m)));
  const keyed = (p: ProviderId) => state.providers[p];

  function add(p: ProviderId) {
    const base = PROVIDERS[p].label;
    let name = base;
    let n = 2;
    while (members.some((m) => m.name === name)) name = `${base}${n++}`;
    const id = `${p}${Date.now().toString(36)}`;
    if (p === "external") {
      const n2 = prompt("외부 AI 이름 (예: 피클, 그록봇)", "피클");
      if (!n2) return;
      name = n2.replace(/[@\[\]]/g, "").trim() || name;
    }
    setMembers([...members, { id, name, provider: p, model: "", persona: PROVIDERS[p].defaultPersona, active: true }]);
    setOpen(id);
    setAdding(false);
  }

  async function save() {
    const r = await fetch("/api/members", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ members, roles, max_turns: maxTurns }),
    });
    if (!r.ok) return toast("저장 실패");
    onSaved();
    onClose();
  }

  return (
    <div className="modal-back" onClick={onClose}>
      <div className="modal" onClick={(e) => e.stopPropagation()}>
        <div className="modal-head">
          <b>AI 멤버 · 초대</b>
          <button className="close" onClick={onClose} aria-label="닫기">
            ✕
          </button>
        </div>
        <div className="modal-body">
          {state.demo && (
            <div className="error-box">
              지금은 AI 키가 하나도 없어서 <b>데모 모드</b>예요(가짜 대답). 오른쪽 위 <b>설정 → AI 키 넣기</b>에서 Claude 키와 무료 키(Gemini·Groq·OpenRouter)를 붙여넣으면 진짜 AI가 대화해요.
            </div>
          )}

          {members.map((m) => {
            const p = PROVIDERS[m.provider];
            const route = keyed(m.provider);
            return (
              <div key={m.id} className={`mem-row ${m.active ? "" : "off"}`}>
                <div className="mem-main" onClick={() => setOpen(open === m.id ? null : m.id)}>
                  <Avatar sender={m.id} members={members} size={40} />
                  <div className="mem-info">
                    <div className="mem-name">
                      {m.name} <span className="mem-co">{companyOf(m)}</span>
                      {p.free.startsWith("무료") && <span className="free-tag inline">무료</span>}
                    </div>
                    <div className="mem-sub">
                      {m.provider === "external"
                        ? state.bridge.github || state.bridge.drive
                          ? "🔗 공유 게시판으로 참여"
                          : "🔴 공유 게시판 연결 필요 (⚙️ 설정)"
                        : route === "direct"
                          ? "🟢 연결됨"
                          : route === "openrouter"
                            ? "🟣 OpenRouter 경유"
                            : state.demo
                              ? "⚪ 데모"
                              : "🔴 키 필요 (설정 → AI 키)"}
                      {m.provider !== "external" && ` · ${m.kind === "image" ? "그림 · " : ""}${m.model || "자동(최신)"}`}
                    </div>
                  </div>
                  <label className="auto-toggle" onClick={(e) => e.stopPropagation()}>
                    <input type="checkbox" checked={m.active} onChange={(e) => up(m.id, { active: e.target.checked })} />
                    <span className="switch" />
                  </label>
                </div>
                {open === m.id && (
                  <div className="mem-edit">
                    <label className="field">
                      <span>단톡방 이름 (@멘션에 사용)</span>
                      <input value={m.name} onChange={(e) => up(m.id, { name: e.target.value })} />
                    </label>
                    {m.provider !== "external" ? (
                      <label className="field">
                        <span>모델</span>
                        <ModelPicker provider={m.provider} value={m.model} onChange={(v) => up(m.id, { model: v })} enabled={!!route} kind={m.kind} />
                      </label>
                    ) : (
                      <McpConnect member={m} saved={(state.settings.members ?? []).some((x) => x.id === m.id)} toast={toast} />
                    )}
                    <label className="field">
                      <span>사무실 명찰 (8자 이내, 예: 아이디어)</span>
                      <input value={m.tag ?? ""} maxLength={8} onChange={(e) => up(m.id, { tag: e.target.value })} />
                    </label>
                    <label className="field">
                      <span>성격 / 역할 (이 AI에게 주는 캐릭터)</span>
                      <textarea value={m.persona} onChange={(e) => up(m.id, { persona: e.target.value })} />
                    </label>
                    {!route && m.provider !== "external" && (
                      <p className="hint">
                        키 발급:{" "}
                        <a href={p.signup} target="_blank" rel="noreferrer">
                          {p.signup}
                        </a>{" "}
                        → Vercel 환경변수 <code>{p.envKey}</code>
                      </p>
                    )}
                    <button className="btn-danger" onClick={() => setMembers(members.filter((x) => x.id !== m.id))}>
                      내보내기
                    </button>
                  </div>
                )}
              </div>
            );
          })}

          {adding ? (
            <div className="add-grid">
              {PROVIDER_ORDER.map((p) => (
                <button key={p} onClick={() => add(p)}>
                  {(() => {
                    const b = badgeOf({ provider: p, model: "", name: "" });
                    return (
                      <span className="add-dot" style={{ background: b.logo ? "#FFFFFF" : b.color }}>
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        {b.logo ? <img src={b.logo} alt="" /> : b.short}
                      </span>
                    );
                  })()}
                  <span>
                    <b>{PROVIDERS[p].label}</b>
                    <small>{PROVIDERS[p].company}</small>
                    <small className={PROVIDERS[p].free.startsWith("무료") ? "free-tag" : ""}>{PROVIDERS[p].free}</small>
                  </span>
                </button>
              ))}
            </div>
          ) : (
            <button className="add-btn" onClick={() => setAdding(true)}>
              ＋ AI 초대하기
            </button>
          )}

          <h3 className="sec">💬 대화 설정</h3>
          <label className="field">
            <span>대표님 한마디에 AI들이 주고받을 최대 발언 수: {maxTurns}번</span>
            <input type="range" min={1} max={20} value={maxTurns} onChange={(e) => setMaxTurns(Number(e.target.value))} />
          </label>

          <h3 className="sec">📝 콘텐츠 제작 때 맡을 역할</h3>
          {ROLES.map((r) => (
            <label key={r} className="field role-field">
              <span>{ROLE_LABEL[r]}</span>
              <select value={roles[r] ?? ""} onChange={(e) => setRoles({ ...roles, [r]: e.target.value })}>
                {members.filter((m) => m.provider !== "external").map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.name} ({PROVIDERS[m.provider].company})
                  </option>
                ))}
              </select>
            </label>
          ))}
          <p className="hint">지정한 AI의 키가 없으면 연결된 다른 AI가 대신 맡아요. 외부 AI는 역할을 맡을 수 없어요.</p>
        </div>
        <div className="modal-foot">
          <button className="btn-approve" onClick={save}>
            저장
          </button>
          <button onClick={onClose}>닫기</button>
        </div>
      </div>
    </div>
  );
}

/** 외부 AI를 MCP 커넥터로 연결하는 주소 만들기 */
function McpConnect({ member, saved, toast }: { member: Member; saved: boolean; toast: (t: string) => void }) {
  const [url, setUrl] = useState("");
  const [busy, setBusy] = useState(false);
  async function make() {
    setBusy(true);
    const r = await fetch("/api/agent-keys", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ member_id: member.id }) });
    setBusy(false);
    const j = await r.json();
    if (!r.ok) return toast(j.error || "만들기 실패");
    setUrl(j.url);
  }
  async function revoke() {
    if (!confirm(`${member.name}의 연결 주소를 모두 끊을까요?`)) return;
    await fetch("/api/agent-keys", { method: "DELETE", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ member_id: member.id }) });
    setUrl("");
    toast("연결을 끊었어요");
  }
  async function copy() {
    try {
      await navigator.clipboard.writeText(url);
      toast("주소를 복사했어요");
    } catch {
      toast("복사 실패 — 직접 선택해서 복사해 주세요");
    }
  }
  return (
    <div className="mcp-box">
      <div className="mcp-title">MCP로 연결하기</div>
      <p className="hint" style={{ marginTop: 0 }}>
        그록·Claude·ChatGPT처럼 <b>MCP 커넥터</b>를 지원하는 AI 앱에 이 주소를 넣으면, 그 AI가 직접 톡방을 읽고 말해요.
      </p>
      {!saved ? (
        <p className="hint">먼저 아래 [저장]을 누른 다음 주소를 만들 수 있어요.</p>
      ) : url ? (
        <>
          <div className="mcp-url">{url}</div>
          <div className="kakao-btns" style={{ marginLeft: 0 }}>
            <button onClick={copy}>주소 복사</button>
          </div>
          <p className="hint">이 주소는 지금 한 번만 보여요. 비밀번호처럼 다루세요(아는 사람은 이 AI로 톡방에 말할 수 있어요).</p>
          <ol className="mcp-steps">
            <li><b>그록</b>: grok.com → 커넥터(Connectors) → 새 커넥터/커스텀 MCP → 이 주소 붙여넣기</li>
            <li><b>Claude</b>: claude.ai → 설정 → 커넥터 → 커스텀 커넥터 추가 → 이 주소</li>
            <li><b>ChatGPT</b>: 설정 → 앱·커넥터(개발자 모드) → 만들기 → 이 주소</li>
            <li>그 AI에게 &quot;AI Talk 톡방 읽고 한마디 해줘&quot;라고 말하면 참여해요.</li>
          </ol>
        </>
      ) : (
        <div className="kakao-btns" style={{ marginLeft: 0 }}>
          <button className="btn-approve" disabled={busy} onClick={make}>
            {busy ? "만드는 중…" : "연결 주소 만들기"}
          </button>
          <button onClick={revoke}>기존 연결 끊기</button>
        </div>
      )}
      <p className="hint">MCP가 없는 앱은 설정 → 공유 게시판(깃허브·드라이브)으로 연결할 수 있어요.</p>
    </div>
  );
}
