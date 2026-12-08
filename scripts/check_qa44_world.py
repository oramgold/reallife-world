"""Check the legacy five-photo save and seven-zone mobile world against the QA launcher."""
import os
import re

from playwright.sync_api import expect, sync_playwright
from check_o2o_preview import OWNER, enter

LEGACY = ["spot_plaza_fountain", "spot_market_lantern", "spot_pine_path",
          "spot_coastal_shells", "spot_moonlight_stone"]
ROSTER = {"sora","haneul","yeonwoo","jisu","minseo","yuna","doyun","minjae","taeho","haedeun"}


def btn(p,pattern):
    return p.get_by_role("button",name=re.compile(pattern)).first


def run(browser):
    c = browser.new_context(viewport={"width":390,"height":844},is_mobile=True,has_touch=True)
    c.add_init_script("""{
      window.qaLabels = new Set();
      const ctx = CanvasRenderingContext2D.prototype, fill = ctx.fillText, draw = ctx.drawImage;
      ctx.fillText = function(text,...args) {
        if (/전시판|마을 NPC/.test(text)) window.qaLabels.add(text);
        return fill.call(this,text,...args);
      };
      const signatures = new WeakMap();
      window.qaSignature = img => {
        if (!signatures.has(img)) {
          const cv = document.createElement('canvas'); cv.width = 16; cv.height = 20;
          const cx = cv.getContext('2d'); draw.call(cx,img,0,0,16,20);
          signatures.set(img,cv.toDataURL());
        }
        return signatures.get(img);
      };
      window.qaFrames = 0;
      ctx.drawImage = function(img,...args) {
        if (window.qaExpected && this.canvas.isConnected && img.width === window.qaWidth &&
            img.height === window.qaHeight && window.qaSignature(img) === window.qaExpected) window.qaFrames++;
        return draw.call(this,img,...args);
      };
    }""")
    pngs = set()
    def note(res):
        if "/assets/characters/" in res.url and res.url.endswith(".png") and res.status == 200:
            pngs.add(res.url.split("/")[-1][:-4])
    c.on("response",note)
    p = enter(c,OWNER)
    p.evaluate("""ids => localStorage.setItem('vica_play_03_photo_campfire_v1', JSON.stringify({
       capturedPhotos: Object.fromEntries(ids.map(spotId=>[spotId,{spotId,capturedKstDay:'2026-12-04'}]))
    }))""",LEGACY)
    p.reload()
    p.wait_for_function("Array.from(qaLabels).some(s=>s.includes('5구역 풍경 전시판'))")
    btn(p,"풍경첩").tap()
    expect(p.get_by_role("heading",name="📸 해든 풍경첩 (5/7)")).to_be_visible()
    expect(p.get_by_text("해든 풍경 전시판",exact=False)).to_be_visible()
    btn(p,"^닫기$").tap()
    btn(p,"캐릭터 \\(10종").tap()
    btn(p,"유나").tap()
    def sprite():
        p.evaluate("""async () => {
          const img = new Image(); img.src='/assets/characters/yuna.png'; await img.decode();
          window.qaWidth=img.width; window.qaHeight=img.height; window.qaExpected=qaSignature(img); window.qaFrames=0;
        }""")
        p.wait_for_function("qaFrames>=3",timeout=7000)
    sprite()
    p.reload()
    sprite()
    assert ROSTER == pngs,pngs
    print("PASS 10 original PNGs loaded, picked Yuna drawn after reload, legacy 5/7 paints plaza board and opens album")
    btn(p,"^♨️ 옆동네$").tap()
    expect(p.get_by_text("🌸 옆 동네 · 벚꽃 온천 마을",exact=True)).to_be_visible()
    btn(p,"노천 온천 족욕").tap()
    expect(btn(p,"노천 온천 족욕")).to_contain_text("(1)")
    p.wait_for_function("Array.from(qaLabels).some(s=>s.includes('태호') && s.includes('마을 NPC'))")
    btn(p,"^🚂 별빛역$").tap()
    expect(p.get_by_text("🚂 옆 동네 · 별빛 기차역 야시장",exact=True)).to_be_visible()
    btn(p,"오늘의 별빛 포춘쿠키").tap()
    expect(p.get_by_text("🔮 별빛 기차역 오늘의 포춘쿠키",exact=True)).to_be_visible()
    btn(p,"^닫기$").tap()
    btn(p,"^🏘️ 광장$").tap()
    tracker=p.locator("button[aria-expanded]").filter(has_text="퀘스트").first
    tracker.tap()
    btn(p,"전체 보기").tap()
    expect(p.get_by_role("heading",name="해든 마을 퀘스트 & 주간 축제")).to_be_visible()
    assert p.evaluate("document.documentElement.scrollWidth<=innerWidth")
    print("PASS onsen travel/soak/NPC label, station travel/fortune, return and mobile quest HUD")
    c.close()


if __name__ == "__main__":
    with sync_playwright() as pw:
        b=pw.chromium.launch(executable_path=os.getenv("CHROMIUM_PATH"),
                             args=["--disable-webgl","--disable-dev-shm-usage"])
        try:
            run(b)
        finally:
            b.close()
