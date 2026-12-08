"""Run on the local QA maker with three unclaimed daily quests (VICA_O2O_QA=1)."""
import json
import os
import time
from http.cookiejar import CookieJar
from urllib.error import HTTPError
from urllib.request import HTTPCookieProcessor, Request, build_opener
from uuid import uuid4


def run():
    origin = os.environ.get("VICA_TEST_QA_URL", "http://127.0.0.1:46578")
    http = build_opener(HTTPCookieProcessor(CookieJar()))

    def request(path, body=None, key=None, expected=200, wait_for_cooldown=False):
        req = Request(origin + path,
                      data=json.dumps(body).encode() if body is not None else None,
                      headers={"Origin": origin, "Content-Type": "application/json",
                               "Idempotency-Key": key or str(uuid4())})
        try:
            response = http.open(req, timeout=20)
        except HTTPError as error:
            response = error
        with response:
            raw = response.read()
            if wait_for_cooldown and response.status == 429:
                delay = json.loads(raw)["retry_after_seconds"]
                assert 0 < delay <= 30, delay
                time.sleep(delay + 0.2)
                return request(path, body, expected=expected)
            assert response.status == expected, (path, response.status, raw[:500])
            if response.headers.get_content_type() == "application/json":
                return json.loads(raw)

    root = "/owner-api/v1/"
    request("/owner-enter", {})
    def act(key, space):
        return request(root + "actions", {"action_key": key, "space_id":
                       f"00000000-0000-4000-8000-{space:012}"}, expected=201, wait_for_cooldown=True)

    def coin():
        return next(row for row in request(root + "wallet")["balances"] if row["asset"] == "COIN")

    daily = [q for q in request(root + "quests")["items"] if q["key"].startswith("daily.")]
    assert len(daily) == 3 and all(q["status"] != "claimed" for q in daily), "Use a fresh QA character/day"
    act("errand.pickup", 203)
    picked_up = time.monotonic()
    gather = next(q for q in daily if q["key"] == "daily.gather")
    for _ in range(max(1, gather["target"] - gather["progress"])):
        act("forest.forage", 301)
    act("festival.contribute", 303)
    if next(q for q in daily if q["key"] == "daily.fish")["status"] != "ready":
        act("fish.cast", 202)
    time.sleep(max(0, 15.2 - (time.monotonic() - picked_up)))
    act("errand.deliver", 209)

    for quest in request(root + "quests")["items"]:
        if not quest["key"].startswith("daily."):
            continue
        assert quest["status"] == "ready", quest
        before = coin()
        key = str(uuid4())
        path = root + "quests/" + quest["id"] + "/claim"
        claimed = request(path, {}, key)
        assert claimed["status"] == "claimed" and request(path, {}, key) == claimed
        assert request(path, {}, expected=409)["code"] == "quest_already_claimed"
        after = coin()
        assert after["total"] - before["total"] == quest["reward"]["coins"]
        assert after["redeemable"] == before["redeemable"]
        print("PASS", quest["key"], "reward, replay, duplicate, wallet")
    assert request(root + "coupon-offers", expected=404)["code"] == "preview_access"


if __name__ == "__main__":
    run()
