"use client";
import { useState } from "react";

export default function Login() {
  const [pw, setPw] = useState("");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    const r = await fetch("/api/login", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ password: pw }) });
    setBusy(false);
    if (r.ok) location.href = "/";
    else setErr((await r.json()).error || "실패");
  }
  return (
    <main className="login">
      <form onSubmit={submit} className="login-card">
        <span className="brand-mark big" aria-hidden="true">
          <svg width="28" height="28" viewBox="0 0 9 9" shapeRendering="crispEdges">
            <path fill="#FFFFFF" d="M1 1h7v5H4L2 8V6H1z" />
            <path fill="#E1251A" d="M2 3h1v1H2zM4 3h1v1H4zM6 3h1v1H6z" />
          </svg>
        </span>
        <span className="login-kicker">ADISSAM&apos;S</span>
        <h1>AI Talk</h1>
        <p>대표님 전용 오피스 출입 비밀번호</p>
        <label htmlFor="pw" className="sr-only">
          비밀번호
        </label>
        <input id="pw" type="password" value={pw} onChange={(e) => setPw(e.target.value)} placeholder="비밀번호" autoFocus />
        {err && <div className="login-err">{err}</div>}
        <button type="submit" disabled={busy}>
          {busy ? "확인 중…" : "출근하기"}
        </button>
      </form>
    </main>
  );
}
