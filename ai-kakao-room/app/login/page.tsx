"use client";
import { useState } from "react";

export default function Login() {
  const [pw, setPw] = useState("");
  const [err, setErr] = useState("");
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const r = await fetch("/api/login", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ password: pw }) });
    if (r.ok) location.href = "/";
    else setErr((await r.json()).error || "실패");
  }
  return (
    <main className="login">
      <form onSubmit={submit} className="login-card">
        <div className="login-logo">💬</div>
        <h1>AI 카톡방</h1>
        <p>대표님 전용 입장 비밀번호</p>
        <input type="password" value={pw} onChange={(e) => setPw(e.target.value)} placeholder="비밀번호" autoFocus />
        {err && <div className="login-err">{err}</div>}
        <button type="submit">입장하기</button>
      </form>
    </main>
  );
}
