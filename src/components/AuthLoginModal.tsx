"use client";

import { useState } from "react";
import {
  clearAuthSession,
  resolveSupabaseUrl,
  setManualBearerToken,
  signInWithSupabasePassword,
  type AuthSession,
} from "@/lib/api";

interface AuthLoginModalProps {
  apiMode: "http" | "mock";
  session: AuthSession | null;
  onSessionChanged: (next: AuthSession | null) => Promise<void>;
  onClose: () => void;
}

export function AuthLoginModal({
  apiMode,
  session,
  onSessionChanged,
  onClose,
}: AuthLoginModalProps) {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [manualToken, setManualToken] = useState("");
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [infoMsg, setInfoMsg] = useState<string | null>(null);

  const supabaseUrl = resolveSupabaseUrl();

  async function handlePasswordLogin(e: React.FormEvent) {
    e.preventDefault();
    setErrorMsg(null);
    setInfoMsg(null);
    setBusy(true);
    try {
      const next = await signInWithSupabasePassword(email, password);
      setInfoMsg(`로그인 완료: ${next.email ?? "authenticated"}`);
      setPassword("");
      await onSessionChanged(next);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "로그인에 실패했습니다.");
    } finally {
      setBusy(false);
    }
  }

  async function handleManualTokenSubmit(e: React.FormEvent) {
    e.preventDefault();
    setErrorMsg(null);
    setInfoMsg(null);
    if (!manualToken.trim()) {
      setErrorMsg("Bearer JWT 토큰을 입력해 주세요.");
      return;
    }
    const next = setManualBearerToken(manualToken);
    setManualToken("");
    setInfoMsg("테스트 Bearer 토큰이 /v1 요청 헤더에 연결되었습니다.");
    await onSessionChanged(next);
  }

  async function handleLogout() {
    clearAuthSession();
    setInfoMsg("세션 토큰이 제거되었습니다.");
    await onSessionChanged(null);
  }

  return (
    <div className="fixed inset-0 z-40 flex items-center justify-center bg-[#2c1d12]/45 p-3 backdrop-blur-[1px]">
      <div className="flex w-full max-w-md flex-col overflow-hidden rounded-2xl border border-[#d9c3a3] bg-[#fffaf0] text-[#3f2818] shadow-xl">
        <div className="flex items-center justify-between border-b border-[#ead9be] bg-[#f7ecda] px-4 py-3">
          <div>
            <h2 className="text-sm font-bold">Supabase 인증 / Bearer 토큰</h2>
            <p className="text-[11px] text-[#7a5d43]">
              실서버(NEXT_PUBLIC_API_BASE_URL) /v1 요청 Authorization 헤더 연결
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg px-2 py-1 text-xs font-semibold text-[#6d5038] hover:bg-[#ead9be]"
          >
            닫기
          </button>
        </div>

        <div className="space-y-3 p-4 text-xs">
          {apiMode === "mock" && (
            <div className="rounded-xl border border-amber-300 bg-amber-50 px-3 py-2 text-[11px] text-amber-900">
              현재 <strong>LOCAL MOCK /v1</strong> 모드입니다. <code>NEXT_PUBLIC_API_BASE_URL</code>을
              설정하면 실서버 모드로 전환되어 아래 Bearer 토큰이 모든 <code>/v1</code> 요청에 전송됩니다.
            </div>
          )}

          {session ? (
            <div className="flex items-center justify-between rounded-xl border border-emerald-300 bg-emerald-50 px-3 py-2.5">
              <div>
                <div className="font-bold text-emerald-900">인증 연결됨</div>
                <div className="text-[11px] text-emerald-800">
                  {session.email ?? "Bearer 세션"} ·{" "}
                  <span className="font-mono">
                    {session.accessToken.slice(0, 12)}...
                  </span>
                </div>
              </div>
              <button
                type="button"
                onClick={() => void handleLogout()}
                className="rounded-lg border border-emerald-400 bg-white px-2.5 py-1 text-[11px] font-semibold text-emerald-800 hover:bg-emerald-100"
              >
                로그아웃
              </button>
            </div>
          ) : (
            <div className="rounded-xl border border-[#e5d2b5] bg-[#fcf4e6] px-3 py-2 text-[11px] text-[#6d5038]">
              현재 저장된 Bearer 토큰이 없습니다.
              {supabaseUrl && (
                <div className="mt-0.5 font-mono text-[10px] text-[#8a6a4d]">
                  Auth 대상: {supabaseUrl}
                </div>
              )}
            </div>
          )}

          {errorMsg && (
            <div className="rounded-xl border border-rose-300 bg-rose-50 px-3 py-2 text-rose-800">
              {errorMsg}
            </div>
          )}
          {infoMsg && (
            <div className="rounded-xl border border-emerald-300 bg-emerald-50 px-3 py-2 text-emerald-800">
              {infoMsg}
            </div>
          )}

          {/* 1. Supabase Email/Password Login */}
          <form
            onSubmit={handlePasswordLogin}
            className="space-y-2 rounded-xl border border-[#e5d2b5] bg-white p-3"
          >
            <div className="font-bold">1. Supabase 이메일/비밀번호 로그인</div>
            <input
              type="email"
              required
              placeholder="user@example.com"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="w-full rounded-lg border border-[#d9c3a3] px-2.5 py-1.5 text-xs"
            />
            <input
              type="password"
              required
              placeholder="비밀번호"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="w-full rounded-lg border border-[#d9c3a3] px-2.5 py-1.5 text-xs"
            />
            <button
              type="submit"
              disabled={busy}
              className="w-full rounded-lg bg-[#529b79] py-1.5 font-semibold text-white hover:bg-[#418464] disabled:opacity-50"
            >
              {busy ? "로그인 중..." : "Supabase 로그인"}
            </button>
          </form>

          {/* 2. Manual Test Bearer Token Input */}
          <form
            onSubmit={handleManualTokenSubmit}
            className="space-y-2 rounded-xl border border-[#e5d2b5] bg-[#fcf4e6] p-3"
          >
            <div className="font-bold">2. 테스트 Bearer JWT 직접 연결</div>
            <textarea
              rows={2}
              placeholder="eyJhbGciOi..."
              value={manualToken}
              onChange={(e) => setManualToken(e.target.value)}
              className="w-full rounded-lg border border-[#d9c3a3] bg-white px-2.5 py-1.5 font-mono text-[11px]"
            />
            <button
              type="submit"
              className="w-full rounded-lg bg-[#4a3220] py-1.5 font-semibold text-[#fff7e8] hover:bg-[#5e412c]"
            >
              Bearer 토큰 적용
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}
