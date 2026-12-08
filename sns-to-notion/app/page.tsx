"use client";

import { useCallback, useEffect, useRef, useState } from "react";

interface SaveResult {
  ok?: boolean;
  duplicate?: boolean;
  notionUrl?: string;
  title?: string;
  summary?: string;
  category?: string;
  tags?: string[];
  platform?: "instagram" | "threads";
  imageCount?: number;
  source?: "apify" | "meta" | "manual";
  error?: string;
  needsManual?: boolean;
}

interface HistoryItem {
  title: string;
  notionUrl: string;
  platform: "instagram" | "threads";
  savedAt: number;
}

const STEPS = ["게시물 읽는 중…", "이미지 살펴보는 중…", "AI가 요약하는 중…", "노션에 정리하는 중…"];
const PW_KEY = "sns2notion.password";
const HISTORY_KEY = "sns2notion.history";

function findUrl(text: string): string {
  return text.match(/https?:\/\/[^\s<>"']+/i)?.[0] ?? text.trim();
}

function timeAgo(ts: number): string {
  const m = Math.round((Date.now() - ts) / 60000);
  if (m < 1) return "방금";
  if (m < 60) return `${m}분 전`;
  const h = Math.round(m / 60);
  if (h < 24) return `${h}시간 전`;
  return `${Math.round(h / 24)}일 전`;
}

export default function Home() {
  const [password, setPassword] = useState("");
  const [url, setUrl] = useState("");
  const [note, setNote] = useState("");
  const [manualText, setManualText] = useState("");
  const [showManual, setShowManual] = useState(false);
  const [busy, setBusy] = useState(false);
  const [step, setStep] = useState(0);
  const [result, setResult] = useState<SaveResult | null>(null);
  const [history, setHistory] = useState<HistoryItem[]>([]);
  const [origin, setOrigin] = useState("");
  const autoStarted = useRef(false);

  const save = useCallback(
    async (opts: { url: string; force?: boolean; manualText?: string; note?: string; password: string }) => {
      setBusy(true);
      setResult(null);
      setStep(0);
      const timer = setInterval(() => setStep((s) => Math.min(s + 1, STEPS.length - 1)), 9000);
      try {
        const res = await fetch("/api/save", {
          method: "POST",
          headers: { "Content-Type": "application/json", "x-app-password": opts.password },
          body: JSON.stringify({
            url: opts.url,
            note: opts.note || undefined,
            manualText: opts.manualText || undefined,
            force: opts.force,
          }),
        });
        const data = (await res.json().catch(() => ({ error: `서버 오류 (${res.status})` }))) as SaveResult;
        setResult(data);
        if (data.needsManual) setShowManual(true);
        if (data.ok && data.notionUrl && data.title) {
          const item: HistoryItem = {
            title: data.title,
            notionUrl: data.notionUrl,
            platform: data.platform ?? "instagram",
            savedAt: Date.now(),
          };
          setHistory((prev) => {
            const next = [item, ...prev.filter((h) => h.notionUrl !== item.notionUrl)].slice(0, 20);
            localStorage.setItem(HISTORY_KEY, JSON.stringify(next));
            return next;
          });
          setUrl("");
          setNote("");
          setManualText("");
          setShowManual(false);
        }
      } catch (e) {
        setResult({ error: e instanceof Error ? e.message : "네트워크 오류가 났어요." });
      } finally {
        clearInterval(timer);
        setBusy(false);
      }
    },
    [],
  );

  // 처음 열 때: 저장된 비밀번호·기록 불러오기, 공유하기(?url= / ?text=)로 들어왔으면 바로 저장
  useEffect(() => {
    setOrigin(window.location.origin);
    const pw = localStorage.getItem(PW_KEY) ?? "";
    setPassword(pw);
    try {
      setHistory(JSON.parse(localStorage.getItem(HISTORY_KEY) ?? "[]"));
    } catch {
      /* 무시 */
    }
    const params = new URLSearchParams(window.location.search);
    const shared = [params.get("url"), params.get("text"), params.get("title")].filter(Boolean).join(" ");
    if (shared && !autoStarted.current) {
      autoStarted.current = true;
      const link = findUrl(shared);
      setUrl(link);
      window.history.replaceState(null, "", "/");
      if (pw) void save({ url: link, password: pw });
    }
  }, [save]);

  const onSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!url.trim() || busy) return;
    localStorage.setItem(PW_KEY, password);
    void save({ url: findUrl(url), note, manualText: showManual ? manualText : "", password });
  };

  const pasteFromClipboard = async () => {
    try {
      const text = await navigator.clipboard.readText();
      if (text) setUrl(findUrl(text));
    } catch {
      /* 브라우저가 클립보드 읽기를 막으면 직접 붙여넣기 */
    }
  };

  return (
    <main>
      <h1>📥 SNS → 노션 스크랩</h1>
      <p className="sub">인스타그램·스레드 링크를 넣으면 AI가 요약해서 노션 데이터베이스에 정리해요.</p>

      <form className="card" onSubmit={onSubmit}>
        <div className="field">
          <label htmlFor="url">게시물 링크</label>
          <div className="row">
            <input
              id="url"
              inputMode="url"
              placeholder="https://www.instagram.com/p/… 또는 threads.com/@…/post/…"
              value={url}
              onChange={(e) => setUrl(e.target.value)}
              disabled={busy}
            />
            <button type="button" onClick={pasteFromClipboard} disabled={busy}>
              붙여넣기
            </button>
          </div>
        </div>

        <div className="field">
          <label htmlFor="note">메모 (선택)</label>
          <textarea
            id="note"
            placeholder="왜 저장했는지, 나중에 어디에 쓸지 적어 두면 노션 페이지에 같이 남아요."
            value={note}
            onChange={(e) => setNote(e.target.value)}
            disabled={busy}
            rows={2}
          />
        </div>

        {showManual && (
          <div className="field">
            <label htmlFor="manual">본문 직접 붙여넣기</label>
            <textarea
              id="manual"
              placeholder="게시물 본문(캡션)을 복사해서 붙여넣어 주세요."
              value={manualText}
              onChange={(e) => setManualText(e.target.value)}
              disabled={busy}
              rows={5}
            />
          </div>
        )}

        <div className="field">
          <label htmlFor="pw">비밀번호</label>
          <input
            id="pw"
            type="password"
            autoComplete="current-password"
            placeholder="APP_PASSWORD (이 기기에 기억돼요)"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            disabled={busy}
          />
        </div>

        <button className="primary" type="submit" disabled={busy || !url.trim()}>
          {busy ? "정리하는 중…" : "노션에 저장"}
        </button>
        {!showManual && (
          <p className="small" style={{ margin: "10px 0 0" }}>
            자동으로 안 읽히면{" "}
            <button type="button" onClick={() => setShowManual(true)} style={{ padding: "2px 8px", fontSize: 13 }}>
              본문 직접 넣기
            </button>
          </p>
        )}
      </form>

      {busy && (
        <div className="card status">
          <div className="spinner" />
          <span>{STEPS[step]} (보통 30초~1분)</span>
        </div>
      )}

      {result && !busy && (
        <div className="card result">
          {result.ok && (
            <>
              <h2>✅ {result.title}</h2>
              <p>{result.summary}</p>
              <div className="tags">
                {result.category && <span className="tag cat">{result.category}</span>}
                {result.tags?.map((t) => (
                  <span key={t} className="tag">
                    #{t}
                  </span>
                ))}
              </div>
              {result.source === "meta" && (
                <p className="small warn">미리보기 정보만 읽혀서 내용이 짧을 수 있어요. (APIFY_TOKEN을 넣으면 더 정확해요)</p>
              )}
              <a className="btn" href={result.notionUrl} target="_blank" rel="noreferrer">
                노션에서 열기 →
              </a>
            </>
          )}
          {result.duplicate && (
            <>
              <p>이미 노션에 저장한 게시물이에요.</p>
              <div className="row">
                <a className="btn" href={result.notionUrl} target="_blank" rel="noreferrer">
                  저장된 페이지 열기
                </a>
                <button
                  type="button"
                  onClick={() => save({ url: findUrl(url), note, force: true, password })}
                >
                  그래도 새로 저장
                </button>
              </div>
            </>
          )}
          {result.error && <p className="error">⚠️ {result.error}</p>}
        </div>
      )}

      {history.length > 0 && (
        <div className="card">
          <label>최근 저장 (이 기기)</label>
          <ul className="list">
            {history.map((h) => (
              <li key={h.notionUrl}>
                <span>{h.platform === "instagram" ? "📸" : "🧵"}</span>
                <a href={h.notionUrl} target="_blank" rel="noreferrer">
                  {h.title}
                </a>
                <span className="when">{timeAgo(h.savedAt)}</span>
              </li>
            ))}
          </ul>
        </div>
      )}

      <details className="card">
        <summary>📱 휴대폰에서 &quot;공유하기&quot;로 바로 저장하기</summary>
        <ol>
          <li>
            <b>안드로이드</b>: 크롬으로 이 페이지를 열고 메뉴 → <b>홈 화면에 추가(앱 설치)</b>. 이후 인스타·스레드에서{" "}
            <b>공유 → 노션 스크랩</b>을 고르면 바로 저장돼요.
          </li>
          <li>
            <b>아이폰</b>: 단축어 앱 → 새 단축어 → 공유 시트에 표시 켜기(받는 항목: URL, 텍스트) →{" "}
            <b>URL 인코딩</b>(단축어 입력) → <b>URL 열기</b> 동작에 아래 주소를 넣고 끝에 <b>URL 인코딩 결과</b>를 붙이세요.
            <br />
            <code>{origin || "https://내-배포-주소"}/?url=</code>
            <br />
            이제 인스타·스레드에서 <b>공유 → 단축어 이름</b>을 누르면 이 페이지가 열리면서 자동 저장돼요.
          </li>
          <li>처음 한 번은 이 페이지에서 비밀번호를 넣고 저장해 두세요. (기기에 기억돼요)</li>
        </ol>
      </details>
    </main>
  );
}
