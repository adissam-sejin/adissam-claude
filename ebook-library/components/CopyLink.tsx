"use client";

import { useState } from "react";

/** 지금 보는 책의 주소를 복사하는 버튼 */
export default function CopyLink({ path, className = "btn big" }: { path: string; className?: string }) {
  const [done, setDone] = useState(false);
  const copy = async () => {
    const url = window.location.origin + path;
    try {
      if (navigator.share && window.matchMedia("(pointer: coarse)").matches) return void (await navigator.share({ url }));
      await navigator.clipboard.writeText(url);
      setDone(true);
      window.setTimeout(() => setDone(false), 1800);
    } catch {
      /* 공유 창을 닫았을 때 */
    }
  };
  return (
    <button type="button" className={className} onClick={copy}>
      {done ? "링크를 복사했어요" : "링크 공유"}
    </button>
  );
}
