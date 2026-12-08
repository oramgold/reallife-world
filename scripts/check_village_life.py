"""Play the three daily activities and visit all three rooms on the following KST day."""
import os
import re

from playwright.sync_api import expect, sync_playwright
from check_o2o_preview import OWNER, QA, enter


def play(browser):
    context = browser.new_context(viewport={"width": 390, "height": 844}, is_mobile=True, has_touch=True)
    page = enter(context, OWNER)
    errors = []
    page.on("pageerror", lambda error: errors.append(str(error)))
    def tap(name):
        page.get_by_role("button", name=name, exact=True).tap()
    def menu():
        page.get_by_role("button", name=re.compile("☰.*메뉴")).tap()
        tap("📜 퀘스트")
        tap("마을 생활")
    def visit(day):
        page.goto(OWNER + "/?play=1&vicaDay=2026-12-" + day)
    def physical_room(name):
        entry = page.get_by_role("button", name=name, exact=True)
        if not entry.count():
            page.get_by_test_id("hud-compact-toggle").tap()
        expect(entry).to_be_visible()
        entry.tap()

    wallet = page.request.get(OWNER + "/owner-api/v1/wallet").json()
    visit("09")
    menu()
    tap("역장 민수")
    tap("생선")
    page.reload()
    menu()
    tap("맑은 국 끓이기")
    expect(page.get_by_text("생선 맑은국", exact=True)).to_be_visible()
    tap("마을 라디오 DJ")
    tap("새벽 첫차를 모는 민수")
    tap("새벽 첫차를 모는 민수")
    expect(page.get_by_role("status").filter(has_text="이미 소개한")).to_be_visible()
    tap("반죽이 부풀길 기다리는 소라")
    tap("비 갠 창가")
    expect(page.get_by_text("비 갠 창가", exact=True)).to_be_visible()
    tap("산책이 된 꿈")
    tap("빗방울")
    tap("깃털을 따라 둥지로")
    expect(page.get_by_role("status").filter(has_text="발자국이 흐려")).to_be_visible()
    tap("물살을 따라 징검다리로")
    tap("연잎을 띄워 건너기")
    expect(page.get_by_text("연잎 배", exact=True)).to_be_visible()
    for room, echo in [("버거집","늘 먹던 생선 맑은국"), ("베이커리","빵집 라디오에서"), ("마이홈","연잎 배 그림자")]:
        visit("10")
        physical_room(room)
        expect(page.locator("aside").filter(has_text=echo)).to_be_visible()
        if room == "베이커리":
            tap("신청곡 듣기")
    assert wallet["balances"] == page.request.get(OWNER + "/owner-api/v1/wallet").json()["balances"]
    # Reuse the browser storage while changing only the real upstream test session.
    other = enter(context, QA)
    def other_character(route):
        req = route.request
        headers = {**req.headers, "Origin": QA}
        headers.pop("cookie", None)
        response = other.request.fetch(req.url.replace(OWNER, QA, 1), method=req.method,
                                       headers=headers, data=req.post_data_buffer)
        route.fulfill(response=response)

    page.route(OWNER + "/owner-api/**", other_character)
    visit("09")
    menu()
    expect(page.get_by_role("button", name="역장 민수", exact=True)).to_be_visible()
    expect(page.get_by_text("오늘 완료", exact=True)).to_have_count(0)
    page.unroute(OWNER + "/owner-api/**", other_character)
    visit("09")
    menu()
    expect(page.get_by_text("생선 맑은국", exact=True)).to_be_visible()
    assert not errors, errors
    context.close()
    print("PASS diner, radio, walking dream, reload, three next-day rooms, A/B/A account isolation, wallet and page errors")


if __name__ == "__main__":
    with sync_playwright() as pw:
        browser = pw.chromium.launch(executable_path=os.environ.get("CHROMIUM_PATH"),
                                     args=["--disable-webgl", "--disable-dev-shm-usage"])
        try:
            play(browser)
        finally:
            browser.close()
