"""Run once against two fresh synthetic launcher accounts (VICA_O2O_QA=1)."""
import os
import re
from uuid import uuid4

from playwright.sync_api import expect, sync_playwright
from check_o2o_preview import OWNER, QA, enter

ADOPT = "/owner-api/v1/pets/adopt"
QUESTS = "/owner-api/v1/quests"


def button(page, pattern):
    return page.get_by_role("button", name=re.compile(pattern)).first


def open_pet(page):
    button(page, "☰.*메뉴").tap()
    button(page, "반려동물 입양|반려견 ♥|반려묘 ♥").tap()


def command(page, origin, path, body):
    return page.request.post(origin + path, data=body, headers={
        "Origin": origin, "Idempotency-Key": str(uuid4())})


def deliver(page, control, path, lose=False):
    url = OWNER + path
    if not lose:
        with page.expect_response(url) as reply:
            control.tap()
        assert reply.value.status in (200, 201), reply.value.status
        return reply.value.json()

    originals = []

    def lose_response(route):
        response = route.fetch()
        assert response.status in (200, 201)
        originals.append((response.json(), route.request.headers["idempotency-key"]))
        route.fulfill(status=503, json={"code": "unavailable", "message": "QA reply lost"})

    page.route(url, lose_response, times=1)
    control.tap()
    expect(page.get_by_text("QA reply lost", exact=False)).to_be_visible()
    with page.expect_response(url) as reply:
        control.tap()
    assert reply.value.status == 200
    assert originals == [(reply.value.json(), reply.value.request.headers["idempotency-key"])]
    return reply.value.json()


def run(browser):
    context = browser.new_context(viewport={"width": 390, "height": 844}, is_mobile=True, has_touch=True)
    b = enter(context, QA)
    p = enter(context, OWNER)
    for url in (QA, OWNER):
        assert not p.request.get(url + QUESTS).json().get("pet"), "Use fresh QA accounts"

    p.evaluate("""localStorage.setItem('vica_local_fallback_pet_v1',JSON.stringify(
        {id:'local-pet-cat',species:'cat',affinity:99,level:4}))""")
    p.reload()
    open_pet(p)
    ctl = button(p, '강아지 입양하기')
    p.route(OWNER + ADOPT, lambda r: r.fulfill(status=404, json={"code":"not_found","message":"QA missing route"}), times=1)
    ctl.tap()
    expect(p.get_by_text("QA missing route", exact=False)).to_be_visible()
    expect(ctl).to_be_visible()
    assert not p.request.get(OWNER + QUESTS).json().get("pet")
    dog = deliver(p, ctl, ADOPT, lose=True)
    assert dog["species"] == "dog"
    path = "/owner-api/v1/pets/" + dog["id"] + "/care"
    dog_after = deliver(p, button(p, '산책하기'), path, lose=True)
    assert dog_after["affinity"] == dog["affinity"] + 10
    assert command(p,OWNER,path,{"activity":"walk"}).status == 429
    assert p.request.get(OWNER+QUESTS).json()["pet"] == dog_after
    p.reload()
    play = button(p,"🦴 간식")
    play.tap()
    play.tap()
    expect(p.get_by_text("브라우저 놀이 Lv.2",exact=False)).to_be_visible()
    assert p.request.get(OWNER+QUESTS).json()["pet"] == dog_after
    print("PASS A: legacy record ignored, 404 stays an error, adopt & care lost reply replay once, cooldown and readback")

    # Keep the same page origin AND localStorage. Switch only its upstream to the
    # other authenticated launcher session. No JSON success response is mocked.
    def account_b(route):
        req = route.request
        headers = {**req.headers, "Origin":QA}
        headers.pop("cookie",None)
        res = b.request.fetch(req.url.replace(OWNER,QA,1),method=req.method,
                              headers=headers,data=req.post_data_buffer)
        route.fulfill(response=res)
    p.route(OWNER + "/owner-api/**", account_b)
    p.reload()
    open_pet(p)
    expect(button(p,'강아지 입양하기')).to_be_visible()
    assert command(b,QA,path,{"activity":"walk"}).status == 404
    button(p,r'고양이 \(cat\)').tap()
    cat = deliver(p,button(p,'고양이 입양하기'),ADOPT)
    assert cat["species"] == "cat" and cat["id"] != dog["id"]
    cat_path = "/owner-api/v1/pets/"+cat["id"]+"/care"
    cat_after = deliver(p,button(p,'산책하기'),cat_path)
    assert cat_after["affinity"] == cat["affinity"] + 10
    assert b.request.get(QA + QUESTS).json()["pet"] == cat_after
    p.reload()
    expect(p.get_by_text("브라우저 놀이 Lv.1", exact=False)).to_be_visible()
    open_pet(p)
    expect(p.get_by_role("heading",name=re.compile("반려묘"))).to_be_visible()
    p.unroute(OWNER + "/owner-api/**", account_b)
    p.reload()
    expect(p.get_by_text("브라우저 놀이 Lv.2", exact=False)).to_be_visible()
    open_pet(p)
    expect(p.get_by_role("heading",name=re.compile("반려견"))).to_be_visible()
    assert p.request.get(OWNER + QUESTS).json()["pet"] == dog_after
    assert command(p,OWNER,cat_path,{"activity":"walk"}).status == 404
    assert command(p,OWNER,"/owner-api/v1/pets/not-a-uuid/care",{}).json()["code"] == "preview_access"
    assert p.request.get(OWNER+ADOPT).status == 404
    print("PASS B: cat adoption, care, real readback, same-origin A→B→A switch, separate play levels and owner-only writes")
    context.close()


if __name__ == "__main__":
    with sync_playwright() as pw:
        browser = pw.chromium.launch(executable_path=os.getenv("CHROMIUM_PATH"),
                                     args=["--disable-webgl","--disable-dev-shm-usage"])
        try:
            run(browser)
        finally:
            browser.close()
