"""Run with Python Playwright and Chromium against an isolated Mac launcher test save.

This check consumes one fish and one carrot. Use VICA_LOCAL_DATA_DIR when starting
the launcher to select a disposable install. Stop other installs first.
"""
import os
import re
from urllib.parse import urlsplit

from playwright.sync_api import expect, sync_playwright


def run(page):
    def button(pattern):
        return page.get_by_role("button", name=re.compile(pattern)).first

    def tap(pattern):
        button(pattern).tap()

    def state():
        return page.evaluate("JSON.parse(localStorage.getItem('vica_play_01_first10_v1'))")

    def complete_day_one(actions):
        for action in actions:
            tap("📍.*이동")
            tap(action)
        assert state()["step"] == "day1_done"

    def resume(utc_time):
        page.evaluate("iso => window.setTestInstant(iso)", utc_time)
        page.evaluate("document.dispatchEvent(new Event('visibilitychange'))")

    def settlement(path, click):
        with page.expect_response(
            lambda r: r.request.method == "POST" and urlsplit(r.url).path.endswith(path)
        ) as result:
            click()
        assert result.value.status == 200
        return result.value.json()

    # Phaser paints its resident prompts and persistent plaza props onto canvas.
    page.add_init_script("""{
        // Only the wall clock moves. Phaser animations and input keep their real timers.
        const NativeDate = window.Date;
        let offset = 0;
        window.setTestInstant = iso => { offset = NativeDate.parse(iso) - NativeDate.now(); };
        window.setTestInstant("2026-12-04T16:00:00Z");
        window.Date = class extends NativeDate {
            constructor(...args) { super(...(args.length ? args : [NativeDate.now() + offset])); }
            static now() { return NativeDate.now() + offset; }
        };
        window.plazaLabels = new Set();
        const paint = CanvasRenderingContext2D.prototype.fillText;
        CanvasRenderingContext2D.prototype.fillText = function(text, ...args) {
            if (typeof text === 'string' && /잔치상|등불길/.test(text)) window.plazaLabels.add(text);
            return paint.call(this, text, ...args);
        };
    }""")
    page.goto("http://127.0.0.1:46170/")
    tap("테스트 캐릭터로 입장")
    page.locator("canvas").first.wait_for()
    page.wait_for_function("Array.from(window.plazaLabels).some(x => x.includes('첫 잔치상 도와줄래'))")
    # A collapsed quest tracker used to intercept touches on the market shortcut.
    tap("^🏮 강변시장$")
    expect(page.get_by_text("강변 시장 거리", exact=True)).to_be_visible()
    tap("🏘️ 광장")
    tap("🏮 등불 이야기")
    tap("강변 시장 거리로 이동")
    tap("🏮 등불 이야기")
    tap("소라에게 편지")
    tap("솔숲 채집길로 이동")
    tap("🏮 솔숲 단서")
    expect(page.get_by_text("광장으로 돌아올", exact=False)).to_be_in_viewport()
    tap("솔방울 부싯돌 받고 달빛 언덕으로 이동")
    expect(page.get_by_text("달빛 언덕 캠핑장", exact=True)).to_be_visible()
    tap("🏘️ 광장")
    expect(page.get_by_text("해든 마을 광장", exact=True)).to_be_visible()

    tap("소라의 첫 잔치상")
    complete_day_one(["허브 쪽지 챙기기", "버섯 바구니 챙기기", "광장 잔치상 차리기"])
    # Cross midnight with the guide open and no reload or resume event.
    resume("2026-12-05T14:59:58Z")
    tap("달빛 다과회 열기")
    expect(button("집에 가서 쉬기")).to_be_visible()
    tap("등불길도 이어하기")
    complete_day_one(["조개 반사경 줍기", "빛 방향 맞추기", "광장 등불길 켜기"])
    resume("2026-12-06T16:00:00Z")
    tap("별빛 풍향계 달기")
    assert state()["completedBranches"] == ["feast", "lantern_path"]

    tap("☰.*메뉴")
    # This action was behind the still-open adventure card on a 390px screen.
    tap("계정.토큰")
    tap("^닫기$")
    held = []
    def delay_read(route):
        held.append((route, route.fetch()))

    page.route("**/owner-api/v1/spaces/*/living", delay_read)
    tap("집에 가서 쉬기")
    expect(button("침대 눕기")).to_be_visible()
    for _ in range(100):
        if held:
            break
        page.wait_for_timeout(100)
    assert held, "Expected a real home read on entry"
    rest = settlement("/living/rest", lambda: tap("침대 눕기"))
    expected_count = f"({rest['restCount']})"
    expect(button("침대 눕기")).to_contain_text(expected_count)
    with page.expect_response(lambda r: r.url.endswith("/living")):
        for route, response in held:
            route.fulfill(response=response)
    page.unroute("**/owner-api/v1/spaces/*/living", delay_read)
    page.evaluate("new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))")
    expect(button("침대 눕기")).to_contain_text(expected_count)

    tap(r"독서 \(지식")
    read = settlement("/living/read", lambda: tap("^읽기$"))
    tap("부엌 요리")
    cooked = settlement("/living/cook", lambda: tap("^요리 시작$"))
    assert cooked["platedDish"]["key"] == "fish_stew"
    assert cooked["readBookKeys"] == read["readBookKeys"]
    page.reload()
    page.wait_for_function("Array.from(window.plazaLabels).some(x => x.includes('도윤의 첫 등불길')) && Array.from(window.plazaLabels).some(x => x.includes('소라의 첫 잔치상'))")
    page.locator("canvas").first.wait_for()
    tap("^마이홈$")
    expect(button("침대 눕기")).to_contain_text(expected_count)
    expect(button(r"독서 \(지식")).to_contain_text(str(read["knowledgeXp"]))
    tap("부엌 요리")
    expect(page.get_by_text("현재 마이홈 식탁 위", exact=False)).to_contain_text("강변 생선 스튜")
    assert state()["completedBranches"] == ["feast", "lantern_path"]


if __name__ == "__main__":
    with sync_playwright() as playwright:
        browser = playwright.chromium.launch(
            executable_path=os.environ.get("CHROMIUM_PATH"),
            args=["--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--disable-dev-shm-usage"],
        )
        page = browser.new_page(viewport={"width": 390, "height": 844}, is_mobile=True, has_touch=True)
        page.set_default_timeout(30000)
        try:
            run(page)
            print("Passed both adventure branches, mobile menu, home settlement and reload")
        finally:
            browser.close()
