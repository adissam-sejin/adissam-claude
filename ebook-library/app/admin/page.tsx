import type { Metadata } from "next";
import { cookies } from "next/headers";
import Admin from "@/components/Admin";
import { AUTH_COOKIE } from "@/lib/auth";
import { getState, store } from "@/lib/store";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "관리자", robots: { index: false } };

export default async function AdminPage() {
  const token = (await cookies()).get(AUTH_COOKIE)?.value || "";
  const st = await getState();
  const authed = !!token && st.has_password && (await store().login(token)) === "ok";
  return <Admin authed={authed} hasPassword={st.has_password} siteName={st.settings.site_name} />;
}
