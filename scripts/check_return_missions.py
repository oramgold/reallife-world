"""Play six story endings on a fresh browser profile against the local QA launcher."""
import os
import re

from playwright.sync_api import expect, sync_playwright

from check_o2o_preview import OWNER, QA, enter


def play(browser):
    context = browser.new_context(viewport={"width": 390, "height": 844}, is_mobile=True, has_touch=True)
    p = enter(context, OWNER)
    p.set_default_timeout(10000)
    p.goto(OWNER + "/?play=1&vicaDay=2026-12-08")

    def tap(label):
        p.get_by_role("button", name=label, exact=True).tap()

    def journal():
        p.get_by_role("button", name=re.compile("☰.*메뉴")).tap()
        tap("📜 퀘스트")
        tap("마을 의뢰")

    def travel(title, place):
        tap(place + "으로 이동")
        tap(title + " 계속하기")

    wallet = p.request.get(OWNER+"/owner-api/v1/wallet").json()["balances"]
    journal()
    runs = [
        ("막차에 남은 봉투", "별빛역", ["목공방 소인", "빵집 소인"], ["소라에게 조용히 건네기","민수와 첫차 배달하기"]),
        ("온천의 마지막 손님", "벚꽃 온천", ["샘물 붓기 −6°","온천수 붓기 +4°","샘물 붓기 −6°"], ["야근한 목수에게 자리 내주기","막차 손님들을 함께 부르기"]),
        ("등대가 잊은 별자리", "달빛 언덕", ["돛별","노별","닻별"], ["어부에게 항로 그려 주기","아이들과 천장에 별 그리기"])
    ]
    count = 0
    for title, place, moves, endings in runs:
        for ending in endings:
            tap(title + " 시작")
            travel(title, place)
            for index, move in enumerate(moves):
                tap(move)
                if count == 2 and index == 0:
                    expect(p.get_by_text("물 온도 44°",exact=False)).to_be_visible()
                    p.reload()
                    tap(title + " 계속하기")
                    travel(title, place)
                    expect(p.get_by_text("물 온도 44°",exact=False)).to_be_visible()
            tap("해든 광장으로 이동")
            tap("광장에 소식 전하기")
            tap(ending)
            count += 1
            expect(p.get_by_text(f"기념품 수첩 ({count}/6)",exact=True)).to_be_visible()
    expect(p.locator("summary").filter(has_text="내일 답장")).to_have_count(6)
    p.goto(OWNER + "/?play=1&vicaDay=2026-12-09")
    journal()
    expect(p.locator("summary").filter(has_text="답장 도착")).to_have_count(6)
    p.get_by_text("밀가루 묻은 편지 · 답장 도착",exact=True).tap()
    expect(p.get_by_text("오늘 첫 빵은 할머니가",exact=False)).to_be_visible()
    assert p.request.get(OWNER+"/owner-api/v1/wallet").json()["balances"] == wallet
    print("PASS mobile: six endings, wrong clue recovery, partial puzzle preserved on reload, six next-day replies, wallet unchanged")
    other = enter(context, QA)
    def other_character(route):
        req = route.request
        headers = {**req.headers, "Origin": QA}
        headers.pop("cookie", None)
        response = other.request.fetch(req.url.replace(OWNER, QA, 1), method=req.method,
                                       headers=headers, data=req.post_data_buffer)
        route.fulfill(response=response)

    p.route(OWNER + "/owner-api/**", other_character)
    p.reload()
    journal()
    expect(p.get_by_role("button", name="막차에 남은 봉투 시작")).to_be_visible()
    expect(p.get_by_text("기념품 수첩", exact=False)).to_have_count(0)
    p.unroute(OWNER + "/owner-api/**", other_character)
    p.reload()
    journal()
    expect(p.get_by_text("기념품 수첩 (6/6)", exact=True)).to_be_visible()
    print("PASS account switch on the same browser origin preserves separate journals")
    context.close()


if __name__ == "__main__":
    with sync_playwright() as pw:
        browser = pw.chromium.launch(executable_path=os.environ.get("CHROMIUM_PATH"),
                                     args=["--disable-webgl","--disable-dev-shm-usage"])
        try:
            play(browser)
        finally:
            browser.close()
