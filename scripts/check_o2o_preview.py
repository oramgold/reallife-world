"""Run once per fresh QA character/day with VICA_O2O_QA=1 and Python Playwright."""
import os
from uuid import uuid4
from playwright.sync_api import expect, sync_playwright

OWNER = os.environ.get("VICA_TEST_OWNER_URL", "http://127.0.0.1:46570")
QA = os.environ.get("VICA_TEST_QA_URL", "http://127.0.0.1:46578")
MISSIONS = "/owner-api/v1/o2o-missions"
WALK = "94000000-0000-4000-8000-000000000001"
CHECKIN = f"{MISSIONS}/{WALK}/checkin"


def enter(context, origin):
    page = context.new_page()
    assert page.goto(origin).status == 200
    with page.expect_response(lambda r: r.url == origin + "/owner-enter") as entry:
        page.get_by_role("button", name="테스트 캐릭터로 입장").tap()
    assert entry.value.status == 200
    page.locator("canvas").first.wait_for()
    return page


def get(page, path):
    res = page.request.get(page.url.split("/?")[0] + path)
    assert res.status == 200, (path, res.status)
    return res.json()


def rewards(page):
    coin = next((b for b in get(page, "/owner-api/v1/wallet")["balances"] if b["asset"] == "COIN"), {})
    wood = next((q["quantity"] for q in get(page, "/owner-api/v1/inventory")["items"]
                 if q["asset"] == "ITEM_WOOD"), 0)
    xp = next((s["xp"] for s in get(page, "/owner-api/v1/quests")["skills"] if s["skill"] == "foraging"), 0)
    return [coin.get("total", 0), coin.get("redeemable", 0), wood, xp, get(page, MISSIONS)["total_stamps"]]


def run(browser):
    context = browser.new_context(viewport={"width": 390, "height": 844}, is_mobile=True, has_touch=True)
    owner = enter(context, OWNER)
    owner_state = rewards(owner)
    qa = enter(context, QA)
    before = rewards(qa)
    records = []
    qa.on("request", lambda r: records.append(r.headers.get("idempotency-key"))
          if r.method == "POST" and r.url == QA + CHECKIN else None)
    open_missions = qa.get_by_role("button", name="현실미션")
    retry = qa.get_by_role("button", name="미션 목록 다시 불러오기")
    # Deliver an unavailable-service response once, then exercise the real retry.
    qa.route(QA + MISSIONS, lambda route: route.fulfill(status=503, json={"code":"unavailable","message":"QA unavailable"}), times=1)
    open_missions.tap()
    expect(retry).to_be_visible()
    expect(qa.get_by_text("오늘의 현실 미션을 불러오는 중", exact=False)).to_have_count(0)
    with qa.expect_response(lambda r: r.url == QA + MISSIONS) as restored:
        retry.tap()
    missions = restored.value.json()["items"]
    assert restored.value.status == 200 and len(missions) == 4
    walk = next(m for m in missions if m["id"] == WALK)
    assert not walk["completed_today"], "Use a fresh QA database or the next KST day."
    button = qa.get_by_text(walk["title"], exact=True).locator("xpath=ancestor::div[.//input][1]").get_by_role("button",name="완료 인증")
    expect(button).to_have_count(1)
    qa.get_by_placeholder("한 줄 기록", exact=False).first.fill("합성 QA 산책")
    accepted = []
    def lose_reply(route):
        actual = route.fetch()
        assert actual.status == 200
        accepted.append(actual.json())
        route.fulfill(status=503, json={"code":"unavailable","message":"QA response lost"})
    qa.route(QA + CHECKIN, lose_reply, times=1)
    button.evaluate("b => { b.click(); b.click(); }")
    expect(qa.get_by_text("서버가 잠시 바빠요", exact=False)).to_be_visible()
    assert len(records) == 1 and len(accepted) == 1
    with qa.expect_response(lambda r: r.url == QA + CHECKIN) as replay:
        button.tap()
    assert replay.value.status == 200 and replay.value.json() == accepted[0]
    assert len(records) == 2 and records[0] and records[0] == records[1]
    expect(qa.get_by_text("✓ 오늘 완료", exact=True)).to_be_visible()
    headers = {"Origin": QA, "Idempotency-Key": str(uuid4())}
    duplicate = qa.request.post(QA + CHECKIN, headers=headers, data={"proof_note":"합성 QA 산책"})
    assert duplicate.status == 409 and duplicate.json()["code"] == "already_checked_in_today"
    qa.reload()
    open_missions.tap()
    expect(qa.get_by_text("✓ 오늘 완료", exact=True)).to_be_visible()
    expect(qa.get_by_text("누적 현실 스탬프:", exact=False)).to_contain_text(f"{before[-1]+1}개")
    after = rewards(qa)
    assert [b-a for a,b in zip(before,after)] == [30,0,1,15,1], (before, after)
    assert rewards(owner) == owner_state
    assert not next(m for m in get(owner, MISSIONS)["items"] if m["id"] == WALK)["completed_today"]
    assert qa.request.post(QA + MISSIONS, headers=headers, data={}).status == 404
    assert qa.request.get(QA + CHECKIN).status == 404
    assert qa.request.get(QA + "/owner-api/v1/coupon-offers").status == 404
    assert qa.request.post(QA + CHECKIN, headers={**headers, "Origin":OWNER}, data={}).status == 403
    assert browser.new_context().request.get(QA + MISSIONS).status == 401
    print("PASS 390x844, list failure and retry 503→200, 4 missions; double tap 1 POST; lost response replay same key 200; different key 409")
    print("PASS reload, delta +30 COIN / +0 redeemable / +1 wood / +15 XP / +1 stamp; owner unchanged; proxy scope checked")
    context.close()


if __name__ == "__main__":
    with sync_playwright() as pw:
        browser = pw.chromium.launch(executable_path=os.getenv("CHROMIUM_PATH"),
                                    args=["--disable-webgl", "--disable-dev-shm-usage"])
        try:
            run(browser)
        finally:
            browser.close()
