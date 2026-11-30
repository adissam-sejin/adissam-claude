"use client";

import { useState } from "react";
import type { AppState } from "./App";
import { PROVIDER_ORDER, PROVIDERS } from "@/lib/providers";

interface Props {
  state: AppState;
  onClose: () => void;
  onSaved: () => void;
  toast: (t: string) => void;
}

function Row({ on, name, desc, envs }: { on: boolean; name: string; desc: string; envs: string }) {
  return (
    <div className="int-row">
      <span className={`int-dot ${on ? "on" : ""}`} />
      <div>
        <div className="int-name">
          {name} <span className="int-state">{on ? "연결됨" : "미연결"}</span>
        </div>
        <div className="int-desc">{desc}</div>
        {!on && <code className="int-env">{envs}</code>}
      </div>
    </div>
  );
}

export default function SettingsModal({ state, onClose, onSaved, toast }: Props) {
  const [f, setF] = useState({ ...state.settings });
  const i = state.integrations;

  async function save() {
    await fetch("/api/settings", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(f) });
    onSaved();
    onClose();
  }

  async function testKakao() {
    const r = await fetch("/api/kakao/test", { method: "POST" });
    const j = await r.json();
    toast(j.ok ? "카톡 '나와의 채팅'으로 보냈어요 🔔" : j.error || "실패");
  }

  const field = (k: keyof typeof f, label: string, multi = false, ph = "") => (
    <label className="field">
      <span>{label}</span>
      {multi ? (
        <textarea value={String(f[k] ?? "")} placeholder={ph} onChange={(e) => setF({ ...f, [k]: e.target.value })} />
      ) : (
        <input value={String(f[k] ?? "")} placeholder={ph} onChange={(e) => setF({ ...f, [k]: e.target.value })} />
      )}
    </label>
  );

  return (
    <div className="modal-back" onClick={onClose}>
      <div className="modal" onClick={(e) => e.stopPropagation()}>
        <div className="modal-head">
          <b>설정</b>
          <button className="close" onClick={onClose} aria-label="닫기">
            ✕
          </button>
        </div>
        <div className="modal-body">
          <h3 className="sec">🏢 브랜드 정보 (AI 팀원들이 참고해요)</h3>
          {field("brand_name", "브랜드 이름")}
          {field("brand_desc", "브랜드 소개 / 상품·서비스", true, "무엇을 파는지, 강점, 가격, 링크 등")}
          {field("target", "타깃 고객")}
          {field("tone", "말투 / 톤")}
          {field("banned_words", "금지어 / 주의사항", true, "예: 최고, 1등, 무조건 (과장 표현)")}
          <label className="field">
            <span>비주얼 스타일 가이드 (그림 AI가 매번 따라요)</span>
            <textarea className="style-guide" value={String(f.brand_style ?? "")} onChange={(e) => setF({ ...f, brand_style: e.target.value })} />
          </label>

          <KeysSection state={state} toast={toast} onSaved={onSaved} />

          <h3 className="sec">🤖 AI 연결</h3>
          {PROVIDER_ORDER.map((p) => (
            <Row
              key={p}
              on={!!state.providers[p]}
              name={`${PROVIDERS[p].label} (${PROVIDERS[p].company})`}
              desc={state.providers[p] === "openrouter" ? "OpenRouter 키로 연결됨" : state.providers[p] ? "연결됨 — 👥 멤버에서 모델·성격을 바꿀 수 있어요" : "키를 넣으면 단톡방에 진짜로 참여해요"}
              envs={PROVIDERS[p].envKey}
            />
          ))}
          <BridgeSection state={state} toast={toast} />

          <h3 className="sec">🔌 기타 연결</h3>
          <Row
            on={i.supabase}
            name="Supabase (영구 저장)"
            desc={i.supabase ? "글·대화가 DB에 저장돼요." : "지금은 파일에 저장 중이에요(배포 환경에선 사라질 수 있음)."}
            envs="SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY"
          />
          <Row on={i.threads} name="스레드 자동 발행" desc="Meta Threads API로 승인 즉시 발행" envs="THREADS_ACCESS_TOKEN, THREADS_USER_ID" />
          <Row on={i.instagram} name="인스타 자동 발행" desc="카드뉴스 이미지를 자동 생성해 캐러셀로 발행" envs="IG_ACCESS_TOKEN, IG_USER_ID" />
          <Row
            on={i.webhook}
            name="자동화 웹훅 (Make·Zapier·n8n)"
            desc="발행 시 글 데이터를 웹훅으로 전송 — 네이버 자동화나 구글시트 기록 등에 활용"
            envs="PUBLISH_WEBHOOK_URL"
          />
          <div className="int-row">
            <span className="int-dot" />
            <div>
              <div className="int-name">네이버 블로그 · 유튜브</div>
              <div className="int-desc">
                네이버는 공식 글쓰기 API가 없고, 유튜브는 영상 파일이 필요해서 승인 후 [복사 → 열기 → 발행했어요]로 마무리해요.
              </div>
            </div>
          </div>
          <Row
            on={i.kakao && i.kakao_linked}
            name="카카오톡 알림 (나에게 보내기)"
            desc={
              !i.kakao
                ? "승인 요청·발행 완료를 내 카톡으로 받아요."
                : i.kakao_linked
                  ? "승인 요청·발행 완료를 내 카톡 '나와의 채팅'으로 보내요."
                  : "아래 [카카오 연결] 버튼으로 로그인 한 번만 해주세요."
            }
            envs="KAKAO_REST_API_KEY"
          />
          {i.kakao && (
            <div className="kakao-btns">
              <a className="btn kakao" href="/api/kakao/login">
                카카오 {i.kakao_linked ? "다시 연결" : "연결"}
              </a>
              {i.kakao_linked && <button onClick={testKakao}>테스트 알림</button>}
            </div>
          )}
          <Row on={i.password} name="입장 비밀번호" desc="링크를 아는 사람이 AI 비용을 쓰지 못하게 막아요." envs="APP_PASSWORD" />
          <p className="hint">환경변수는 Vercel → Project → Settings → Environment Variables 에서 넣고 재배포하면 적용돼요. 자세한 방법은 README 참고.</p>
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

function BridgeSection({ state, toast }: { state: AppState; toast: (t: string) => void }) {
  const b = state.bridge;
  const externals = (state.settings.members ?? []).filter((m) => m.provider === "external");
  const name = externals[0]?.name ?? "피클";
  const ghText = b.issue_url
    ? `너는 'Adissam's AI Talk' 단톡방의 멤버 "${name}"이야. 대화는 깃허브 이슈 ${b.issue_url} 에 댓글로 쌓여.\n이 이슈의 최신 댓글들을 읽고, 네 의견을 댓글로 달아줘. 댓글 첫머리에 반드시 [${name}] 을 붙여. 다른 멤버를 부를 땐 @이름 을 써. (30분마다 확인해서 새 글이 있으면 답해줘)`
    : "";
  const driveText = `너는 'Adissam's AI Talk' 단톡방의 멤버 "${name}"이야. 구글 드라이브 "AI톡방/대화기록.md" 파일에 대화가 쌓여.\n그 파일을 읽고, 네 답장을 "AI톡방/보낸메시지" 폴더에 새 파일로 만들어줘. 파일 첫머리에 반드시 [${name}] 을 붙여. 다른 멤버를 부를 땐 @이름 을 써.`;
  async function copy(t: string) {
    try {
      await navigator.clipboard.writeText(t);
      toast("복사했어요. 외부 AI 앱에 붙여넣으세요");
    } catch {
      toast("복사 실패");
    }
  }
  async function sync() {
    const r = await fetch("/api/bridge", { method: "POST" });
    const j = await r.json();
    toast(j.error ? "동기화 오류: " + j.error : j.ran ? "동기화했어요" : "연결된 게시판이 없어요");
  }
  return (
    <>
      <h3 className="sec">공유 게시판 (외부 AI 연결)</h3>
      <p className="hint" style={{ marginTop: 0 }}>
        피클·그록봇·ChatGPT처럼 각자 앱에서 쓰는 AI도 깃허브나 구글드라이브를 같이 보면서 대화에 참여할 수 있어요. 👥 에서 &quot;외부 AI&quot;로 초대한 뒤, 아래 문구를 그 AI 앱에 붙여넣어 시키세요.
      </p>
      <Row on={b.github} name="깃허브 이슈" desc={b.issue_url ? b.issue_url : "토큰을 넣으면 이슈가 자동으로 만들어져요"} envs="GITHUB_TOKEN, GITHUB_REPO" />
      <Row on={b.drive} name="구글드라이브 (Apps Script)" desc="내 드라이브 'AI톡방' 폴더로 주고받아요" envs="DRIVE_BRIDGE_URL, DRIVE_BRIDGE_SECRET" />
      {(b.github || b.drive) && (
        <div className="bridge-box">
          <div className="hint" style={{ margin: 0 }}>
            마지막 동기화: {b.last_sync ? new Date(b.last_sync).toLocaleString("ko-KR") : "아직"} {b.last_error && <span className="err-text">· 오류: {b.last_error}</span>}
          </div>
          <div className="kakao-btns" style={{ marginLeft: 0 }}>
            <button onClick={sync}>지금 동기화</button>
            {ghText && <button onClick={() => copy(ghText)}>깃허브용 지시문 복사</button>}
            {b.drive && <button onClick={() => copy(driveText)}>드라이브용 지시문 복사</button>}
          </div>
        </div>
      )}
    </>
  );
}

const KEY_ROWS: { key: string; label: string; free?: boolean; url: string }[] = [
  { key: "ANTHROPIC_API_KEY", label: "Claude", url: "https://console.anthropic.com/settings/keys" },
  { key: "GEMINI_API_KEY", label: "Gemini", free: true, url: "https://aistudio.google.com/apikey" },
  { key: "GROQ_API_KEY", label: "Groq (GPT-OSS·Qwen)", free: true, url: "https://console.groq.com/keys" },
  { key: "OPENROUTER_API_KEY", label: "OpenRouter (Gemma·Nemotron)", free: true, url: "https://openrouter.ai/keys" },
  { key: "OPENAI_API_KEY", label: "ChatGPT", url: "https://platform.openai.com/api-keys" },
  { key: "XAI_API_KEY", label: "Grok", url: "https://console.x.ai/" },
  { key: "DEEPSEEK_API_KEY", label: "DeepSeek", url: "https://platform.deepseek.com/api_keys" },
  { key: "PERPLEXITY_API_KEY", label: "Perplexity", url: "https://www.perplexity.ai/settings/api" },
];

function KeysSection({ state, toast, onSaved }: { state: AppState; toast: (t: string) => void; onSaved: () => void }) {
  const [vals, setVals] = useState<Record<string, string>>({});
  const [more, setMore] = useState(false);
  async function save(key: string, value: string) {
    const r = await fetch("/api/keys", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ [key]: value }) });
    if (!r.ok) return toast("저장 실패");
    setVals({ ...vals, [key]: "" });
    toast(value ? "키를 저장했어요 🔑" : "키를 지웠어요");
    onSaved();
  }
  const rows = more ? KEY_ROWS : KEY_ROWS.slice(0, 4);
  return (
    <>
      <h3 className="sec">🔑 AI 키 넣기</h3>
      <p className="hint" style={{ marginTop: 0 }}>각 사이트에서 키를 만들어 붙여넣고 저장하세요. 저장된 키는 다시 보이지 않아요.</p>
      {rows.map((r) => {
        const set = state.keys_set?.[r.key];
        const env = state.keys_from_env?.[r.key];
        return (
          <div key={r.key} className="key-row">
            <div className="key-head">
              <b>{r.label}</b> {r.free && <span className="free-tag inline">무료</span>}
              <span className={`key-state ${set ? "on" : ""}`}>{set ? "✓ 저장됨" : "미입력"}</span>
              <a href={r.url} target="_blank" rel="noreferrer" className="key-link">
                키 받기 ↗
              </a>
            </div>
            {!env && (
              <div className="key-input">
                <input type="password" autoComplete="off" placeholder={set ? "새 키로 바꾸려면 입력" : "여기에 붙여넣기"} value={vals[r.key] ?? ""} onChange={(e) => setVals({ ...vals, [r.key]: e.target.value })} />
                <button disabled={!vals[r.key]} onClick={() => save(r.key, vals[r.key] ?? "")}>
                  저장
                </button>
                {set && <button onClick={() => confirm("이 키를 지울까요?") && save(r.key, "")}>지우기</button>}
              </div>
            )}
          </div>
        );
      })}
      {!more && (
        <button className="add-btn" style={{ padding: 10, fontSize: 13 }} onClick={() => setMore(true)}>
          유료 AI 키 더보기 (ChatGPT·Grok·DeepSeek·Perplexity)
        </button>
      )}
    </>
  );
}
