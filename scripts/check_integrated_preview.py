"""Exercise the integrated localhost preview using a disposable seeded test character."""
import os
from contextlib import nullcontext
import re
from playwright.sync_api import expect, sync_playwright

URL = os.environ.get("VICA_TEST_OWNER_URL", "http://127.0.0.1:46570").rstrip("/") + "/"
MAIL = "vica_play_02_postbox_v1"
ALBUM = "vica_play_03_photo_campfire_v1"


def button(page, pattern):
    return page.get_by_role("button", name=re.compile(pattern)).first


def saved(page, key):
    return page.evaluate("key => JSON.parse(localStorage.getItem(key))", key)


def enter(page):
    assert page.goto(URL).status == 200
    with page.expect_response(lambda r: r.url == URL + "owner-enter") as response:
        button(page, "테스트 캐릭터로 입장").tap()
    assert response.value.status == 200
    page.locator("canvas").first.wait_for()


def keepsakes(page):
    # Change only the test wall clock, preserving live timers and Phaser input.
    page.add_init_script("""{
        const Native = Date;
        let offset = 0;
        window.setTestTime = iso => { offset = Native.parse(iso) - Native.now(); };
        window.setTestTime('2026-12-05T04:00:00Z');
        window.Date = class extends Native {
            constructor(...args) { super(...(args.length ? args : [Native.now() + offset])); }
            static now() { return Native.now() + offset; }
        };
        window.painted = new Set();
        const paint = CanvasRenderingContext2D.prototype.fillText;
        CanvasRenderingContext2D.prototype.fillText = function(text, ...args) {
            if (/가랜드|전시판/.test(text)) window.painted.add(text);
            return paint.call(this, text, ...args);
        };
    }""")
    enter(page)
    tap = lambda pattern: button(page, pattern).tap()
    # Start Sora's story, then inspect a day with her letter before finishing it.
    tap("소라의 첫 잔치상")
    tap("우체통")
    expect(page.get_by_text("해든 광장에 따뜻한 냄새가 피어올라요", exact=False)).to_be_visible()
    expect(page.get_by_text("첫 잔치상 기억 반영", exact=False)).to_have_count(0)

    def reply(day, expected):
        expect(page.get_by_text(day + " 도착한 편지")).to_be_visible()
        options = page.get_by_text("짧은 답장을 골라", exact=False).locator("..").get_by_role("button")
        options.first.evaluate("el => { el.click(); el.click(); }")
        expect(options).to_have_count(0)
        mail = saved(page, MAIL)
        assert len(mail["repliedDays"]) == len(mail["unlockedStamps"]) == expected

    reply("2026-12-05", 1)
    tap("^닫기$")
    tap("우체통")
    expect(page.get_by_text("오늘의 우표가", exact=False)).to_be_visible()
    first_letter = page.locator("h3").filter(has_text="💌").inner_text()
    page.evaluate("setTestTime('2026-12-05T14:59:58Z'); window.dispatchEvent(new Event('focus'))")
    reply("2026-12-06", 2)
    assert page.locator("h3").filter(has_text="💌").inner_text() != first_letter
    page.evaluate("setTestTime('2026-12-07T02:00:00Z'); window.dispatchEvent(new Event('focus'))")
    reply("2026-12-07", 3)
    expect(page.get_by_text("상설 장식되었어요!", exact=False)).to_be_visible()
    tap("^닫기$")
    print("PASS same-tab KST midnight, duplicate reply, 3 stamps", flush=True)

    tap("풍경첩")
    for i, zone in enumerate(["광장", "강변 시장", "솔숲", "해변", "달빛 언덕"]):
        if i:
            tap(zone + ".*이동")
            tap("풍경첩")
        tap("여기서 찰칵")
        assert len(saved(page, ALBUM)["capturedPhotos"]) == i + 1
    expect(page.get_by_text("5구역 완주", exact=False).last).to_be_visible()
    tap("^닫기$")
    tap("🏘️ 광장")
    tap("모닥불")
    tap("굽기 시작")
    for side in ["뒤집기!", "꺼내기 완료"]:
        tap("부채질")
        page.wait_for_timeout(2100)
        tap(side)
    expect(page.get_by_text(re.compile(r"완성! 총 \d+점 / 300점"))).to_be_visible()
    album = saved(page, ALBUM)
    score = album["campfireBestScore"]
    assert 120 <= score <= 300 and album["campfirePlays"] == 1
    enter(page)
    for label in ["우정 가랜드", "5구역 풍경 전시판"]:
        page.wait_for_function("label => [...window.painted].some(s => s.includes(label))", arg=label)
    assert saved(page, ALBUM) == album
    assert len(saved(page, MAIL)["unlockedStamps"]) == 3
    print("PASS 5 zone photos, gallery and garland drawn on reentry, campfire", score, "/300", flush=True)


def unfinished_lantern(page):
    # Doyun sends the letter for December 6. The player has only chosen his story.
    page.clock.set_fixed_time("2026-12-06T04:00:00Z")
    enter(page)
    button(page, "도윤의 첫 등불길").tap()
    button(page, "우체통").tap()
    expect(page.get_by_text("오늘 저녁 광장 불빛을 준비하고 있어", exact=False)).to_be_visible()
    expect(page.get_by_text("첫 등불길 기억 반영", exact=False)).to_have_count(0)
    button(page, "광장 불빛이 정말 포근해요").tap()
    expect(page.get_by_text("오늘 저녁에도 환하게 켜둘게", exact=False)).to_be_visible()
    print("PASS unfinished lantern story and reply", flush=True)


def activities(page):
    requests = []
    path = "/owner-api/v1/actions"
    page.on("request", lambda req: requests.append(req.post_data_json["action_key"])
            if req.method == "POST" and req.url.endswith(path) else None)
    enter(page)
    tap = lambda pattern: button(page, pattern).tap()
    for theme, action in [("wood", "craft.table"), ("cook", "bake.bread"), ("fish", "fish.cast")]:
        for mode in ["cancel", "close", "switch", "complete"]:
            start = len(requests)
            tap("☰.*메뉴")
            tap("해든 공방" if theme == "wood" else "텃밭·낚시")
            if theme == "wood":
                tap("식탁 제작 실행")
                moves = [button(page, s) for s in ["왼쪽 위", "오른쪽 위", "왼쪽 아래", "오른쪽 아래"] for _ in range(2)]
                alternate = "원목 의자"
            elif theme == "cook":
                tap("^베이커리·요리$")
                tap("오븐에서 빵 굽기")
                order = page.get_by_text(re.compile(r"^[123]\. ")).all_inner_texts()
                assert len(order) == 3
                moves = [button(page, " ".join(s.split()[2:])) for s in order]
                alternate = "낚시터"
            else:
                tap("^낚시터$")
                tap(r"낚시하기 .*fish.cast")
                tap("지금 채기")
                moves = [button(page, "릴 빠르게")] * 4
                alternate = "베이커리·요리"
            for move in moves[:-1]:
                move.tap()
            # Dispatch both final inputs in the same event turn before React repaints.
            next_button = {"cancel": "취소", "close": "닫기", "switch": alternate, "complete": None}[mode]
            response = (page.expect_response(lambda r: r.url.endswith(path) and r.request.method == "POST")
                        if mode == "complete" else nullcontext())
            with response as result:
                moves[-1].evaluate("""(b, label) => {
                b.click(); b.click();
                if (label) {
                    const next = [...document.querySelectorAll('button')].find(el =>
                        el.offsetWidth && el.textContent.trim().startsWith(label));
                    if (!next) throw Error('Missing control ' + label);
                    next.click();
                }
            }""", next_button)
            page.wait_for_timeout(650)
            if mode == "complete":
                assert requests[start:] == [action], requests
                assert result.value.status in (200, 201), (action, result.value.status)
                assert result.value.json()["action_key"] == action
            else:
                assert len(requests) == start, requests
            if mode != "close":
                tap("^닫기$")
            print("PASS", action, mode, len(requests)-start, result.value.status if mode == "complete" else "", flush=True)


if __name__ == "__main__":
    with sync_playwright() as pw:
        browser = pw.chromium.launch(executable_path=os.getenv("CHROMIUM_PATH"),
            args=["--disable-webgl", "--disable-dev-shm-usage"])
        for test in (keepsakes, unfinished_lantern, activities):
            ctx = browser.new_context(viewport={"width":390,"height":844}, is_mobile=True, has_touch=True)
            page = ctx.new_page()
            page.set_default_timeout(9000)
            errors = []
            page.on("pageerror", lambda err: errors.append(str(err)))
            test(page)
            assert not errors, errors
            ctx.close()
        browser.close()
