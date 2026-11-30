import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { AUTH_COOKIE } from "./auth";
import { setRuntimeKeys } from "./keys";
import { setAuthToken, store, UnauthorizedError } from "./store";
import { Settings } from "./types";

/** 요청 시작: 쿠키의 입장 토큰으로 DB를 열고, 저장된 API 키를 불러온다 */
export async function begin(): Promise<Settings> {
  setAuthToken((await cookies()).get(AUTH_COOKIE)?.value ?? "");
  const s = await store().getSettings();
  setRuntimeKeys(s.api_keys);
  return s;
}

export function unauthorized() {
  return NextResponse.json({ error: "로그인이 필요해요" }, { status: 401 });
}

/** API 라우트를 감싸서 로그인 안 된 요청은 401 */
export function guard<A extends unknown[]>(fn: (...args: A) => Promise<Response>) {
  return async (...args: A): Promise<Response> => {
    try {
      await begin();
      return await fn(...args);
    } catch (e) {
      if (e instanceof UnauthorizedError) return unauthorized();
      throw e;
    }
  };
}
