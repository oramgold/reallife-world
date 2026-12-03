/**
 * Lightweight Supabase Auth session store for LIVE HTTP mode (NEXT_PUBLIC_API_BASE_URL).
 * Zero external runtime dependencies: calls Supabase GoTrue REST endpoint directly
 * and exposes the Bearer access_token for /v1 API requests.
 */

export interface AuthSession {
  accessToken: string;
  email?: string;
  userId?: string;
}

const STORAGE_KEY = "reallife_world_auth_session_v1";

type SessionListener = (session: AuthSession | null) => void;

const listeners = new Set<SessionListener>();
let memorySession: AuthSession | null = null;

function readStorage(): AuthSession | null {
  if (typeof window === "undefined") return memorySession;
  try {
    const raw = window.sessionStorage.getItem(STORAGE_KEY);
    if (!raw) return memorySession;
    const parsed = JSON.parse(raw) as AuthSession;
    if (parsed && typeof parsed.accessToken === "string" && parsed.accessToken) {
      memorySession = parsed;
      return parsed;
    }
  } catch {
    // Ignore storage access errors in restricted browsers
  }
  return memorySession;
}

function writeStorage(session: AuthSession | null): void {
  memorySession = session;
  if (typeof window !== "undefined") {
    try {
      if (session) {
        window.sessionStorage.setItem(STORAGE_KEY, JSON.stringify(session));
      } else {
        window.sessionStorage.removeItem(STORAGE_KEY);
      }
    } catch {
      // Ignore storage access errors
    }
  }
  for (const listener of listeners) {
    listener(session);
  }
}

export function getAuthSession(): AuthSession | null {
  return readStorage();
}

export function getAccessToken(): string | null {
  return readStorage()?.accessToken ?? null;
}

export function setManualBearerToken(token: string, label?: string): AuthSession {
  const cleaned = token.replace(/^Bearer\s+/i, "").trim();
  const session: AuthSession = {
    accessToken: cleaned,
    email: label?.trim() || "test-bearer-session",
  };
  writeStorage(session);
  return session;
}

export function clearAuthSession(): void {
  writeStorage(null);
}

export function subscribeAuthSession(listener: SessionListener): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/**
 * Resolves the Supabase project base URL for GoTrue auth calls.
 * Uses NEXT_PUBLIC_SUPABASE_URL if configured, or strips /functions/v1/api from NEXT_PUBLIC_API_BASE_URL.
 */
export function resolveSupabaseUrl(): string | null {
  const explicit = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim();
  if (explicit) return explicit.replace(/\/+$/, "");

  const apiBase = process.env.NEXT_PUBLIC_API_BASE_URL?.trim();
  if (!apiBase) return null;
  return apiBase.replace(/\/functions\/v1\/api\/?$/, "").replace(/\/+$/, "");
}

export async function signInWithSupabasePassword(
  email: string,
  password: string
): Promise<AuthSession> {
  const supabaseUrl = resolveSupabaseUrl();
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY?.trim();

  if (!supabaseUrl || !anonKey) {
    throw new Error(
      "NEXT_PUBLIC_SUPABASE_URL 및 NEXT_PUBLIC_SUPABASE_ANON_KEY 환경변수가 필요합니다. (또는 아래 테스트 Bearer 토큰 직접 입력을 사용해 주세요.)"
    );
  }

  const res = await fetch(
    `${supabaseUrl}/auth/v1/token?grant_type=password`,
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        apikey: anonKey,
      },
      body: JSON.stringify({ email: email.trim(), password }),
    }
  );

  const data = (await res.json().catch(() => null)) as {
    access_token?: string;
    user?: { id?: string; email?: string };
    error_description?: string;
    msg?: string;
  } | null;

  if (!res.ok || !data?.access_token) {
    throw new Error(
      data?.error_description ||
        data?.msg ||
        `Supabase 로그인 실패 (HTTP ${res.status})`
    );
  }

  const session: AuthSession = {
    accessToken: data.access_token,
    email: data.user?.email ?? email.trim(),
    userId: data.user?.id,
  };
  writeStorage(session);
  return session;
}
