// PDF를 브라우저에서 그림으로 바꾸는 pdf.js 를 public/pdfjs 로 복사합니다 (npm install 때 자동 실행).
import { cpSync, existsSync, mkdirSync, rmSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const src = join(root, "node_modules", "pdfjs-dist");
const out = join(root, "public", "pdfjs");

if (!existsSync(src)) {
  console.warn("[copy-pdfjs] pdfjs-dist 가 아직 설치되지 않았어요. 건너뜁니다.");
  process.exit(0);
}
rmSync(out, { recursive: true, force: true });
mkdirSync(out, { recursive: true });
// 오래된 브라우저에서도 돌아가는 legacy 빌드
cpSync(join(src, "legacy", "build", "pdf.min.mjs"), join(out, "pdf.min.mjs"));
cpSync(join(src, "legacy", "build", "pdf.worker.min.mjs"), join(out, "pdf.worker.min.mjs"));
for (const dir of ["cmaps", "standard_fonts", "wasm"]) {
  if (existsSync(join(src, dir))) cpSync(join(src, dir), join(out, dir), { recursive: true });
}
console.log("[copy-pdfjs] public/pdfjs 준비 완료");
