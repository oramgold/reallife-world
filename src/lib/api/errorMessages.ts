import { ApiClientError } from "./types";

const HANGUL_RE = /[가-힣]/;

const GENERIC_HTTP_MSG_RE = /^request failed with status \d+$/i;

function withServerDetail(baseKo: string, rawMsg?: string): string {
  const trimmed = (rawMsg || "").trim();
  if (!trimmed || GENERIC_HTTP_MSG_RE.test(trimmed)) {
    return baseKo;
  }
  return `${baseKo} (${trimmed})`;
}

/**
 * Formats API and unexpected client errors into clear, actionable Korean messages
 * so players never see cryptic raw strings like "[403 http_403] Request failed with status 403".
 */
export function formatApiError(
  err: unknown,
  fallback = "요청을 처리하지 못했어요. 잠시 후 다시 시도해 주세요."
): string {
  if (!(err instanceof ApiClientError)) {
    if (err instanceof Error && HANGUL_RE.test(err.message)) {
      return err.message;
    }
    return fallback;
  }

  const code = (err.code || "").toLowerCase();

  // Preserve server messages that are already written in Korean
  if (err.message && HANGUL_RE.test(err.message)) {
    if (err.status === 429 && err.retryAfterSeconds && !err.message.includes("초")) {
      return `${err.message} (${err.retryAfterSeconds}초 후 다시 시도)`;
    }
    return err.message;
  }

  if (err.status === 429 || code === "rate_limited" || code === "cooldown_active") {
    return err.retryAfterSeconds
      ? `잠시 기다려 주세요. (${err.retryAfterSeconds}초 후 다시 시도할 수 있어요)`
      : "아직 쿨다운 중이에요. 잠시 후 다시 시도해 주세요.";
  }

  if (code === "missing_skill" || code === "skill_locked") {
    return "아직 해금되지 않은 활동이에요. 레벨을 올리거나 선행 활동을 먼저 진행해 보세요.";
  }

  if (code === "insufficient_balance" || code === "insufficient_funds") {
    return "보유 코인이 부족해요. 마을 활동이나 퀘스트로 코인을 모아 보세요.";
  }

  if (
    code === "insufficient_item" ||
    code === "insufficient_inventory" ||
    code === "missing_item"
  ) {
    return "필요한 재료가 부족해요. 인벤토리를 확인해 주세요.";
  }

  if (code === "already_checked_in_today") {
    return "오늘은 이미 체크인을 완료했어요! 내일 다시 참여해 주세요.";
  }

  if (code === "already_adopted" || code === "pet_already_adopted") {
    return "이미 반려동물을 입양했어요.";
  }

  if (err.status === 401 || code === "unauthorized" || code === "http_401") {
    return "로그인이 필요하거나 세션이 만료되었어요. 메뉴에서 다시 로그인해 주세요.";
  }

  if (
    err.status === 403 ||
    code === "not_permitted" ||
    code === "forbidden" ||
    code === "http_403"
  ) {
    return withServerDetail(
      "지금은 이 활동을 실행할 수 없어요. 로그인 상태나 재료·레벨 조건을 확인해 주세요.",
      err.message
    );
  }

  if (code === "not_found") return "요청한 대상을 찾을 수 없어요. 목록을 새로 열어 확인해 주세요.";

  if (err.status === 404 || code === "http_404") {
    return withServerDetail(
      "현재 연결된 서버에서 아직 지원하지 않는 기능이에요.",
      err.message
    );
  }

  if (err.status === 409 || code === "conflict") {
    return withServerDetail(
      "현재 상태에서는 실행할 수 없어요. 재료나 진행 조건을 확인해 주세요.",
      err.message
    );
  }

  if (err.status >= 500) {
    return "서버가 잠시 바빠요. 잠시 후 다시 시도해 주세요.";
  }

  return withServerDetail(fallback, err.message);
}
