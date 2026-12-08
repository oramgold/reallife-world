import { describe, expect, it } from "vitest";
import { formatApiError } from "../errorMessages";
import { ApiClientError } from "../types";

describe("formatApiError", () => {
  it("maps raw 403/404/401/429/500 ApiClientError into clear Korean messages", () => {
    const e403 = new ApiClientError(403, {
      code: "http_403",
      message: "Request failed with status 403",
    });
    expect(formatApiError(e403)).toContain("실행할 수 없어요");
    expect(formatApiError(e403)).not.toContain("http_403");

    const e404 = new ApiClientError(404, {
      code: "http_404",
      message: "Request failed with status 404",
    });
    expect(formatApiError(e404)).toContain("지원하지 않는 기능");

    const e401 = new ApiClientError(401, {
      code: "unauthorized",
      message: "Unauthorized",
    });
    expect(formatApiError(e401)).toContain("로그인");

    const e429 = new ApiClientError(429, {
      code: "rate_limited",
      message: "Too many requests",
      retry_after_seconds: 18,
    });
    expect(formatApiError(e429)).toContain("18초");

    const e500 = new ApiClientError(500, {
      code: "http_500",
      message: "Internal error",
    });
    expect(formatApiError(e500)).toContain("잠시 후 다시 시도");
  });

  it("maps domain rejection codes and preserves Korean server messages", () => {
    const missingSkill = new ApiClientError(403, {
      code: "missing_skill",
      message: "Skill level 3 required",
    });
    expect(formatApiError(missingSkill)).toContain("해금되지 않은 활동");

    const koreanMsg = new ApiClientError(409, {
      code: "insufficient_item",
      message: "당근 씨앗이 1개 필요합니다.",
    });
    expect(formatApiError(koreanMsg)).toBe("당근 씨앗이 1개 필요합니다.");
  });
});
