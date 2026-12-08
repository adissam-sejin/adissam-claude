import { timingSafeEqual } from "crypto";

/** APP_PASSWORD가 맞는지 확인합니다. 배포 환경에서 비밀번호가 없으면 막습니다. */
export function checkPassword(given: string | null | undefined): string | null {
  const expected = process.env.APP_PASSWORD;
  if (!expected) {
    return process.env.VERCEL || process.env.NODE_ENV === "production"
      ? "APP_PASSWORD가 설정되지 않았어요. 배포 환경 변수에 비밀번호를 넣어 주세요."
      : null; // 내 컴퓨터에서 테스트할 때는 통과
  }
  const a = Buffer.from(given ?? "");
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b) ? null : "비밀번호가 맞지 않아요.";
}
