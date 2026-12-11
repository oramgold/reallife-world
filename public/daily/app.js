const $ = (id) => document.getElementById(id);
const show = (id, visible) => {
  $(id).hidden = !visible;
};
const notice = (text) => {
  $("notice").textContent = text;
};
const errors = {
  invalid_pair:
    "연결 코드를 확인해 주세요. 이미 연결한 폰은 원래 브라우저에서 열 수 있어요.",
  invalid_invite:
    "이미 사용했거나 만료된 초대예요. 친구에게 새 초대를 요청해 주세요.",
  own_invite: "내 초대 링크예요. 친구에게 보내 주세요.",
  name_required: "먼저 별명을 정해 주세요.",
  stale_card:
    "한국 날짜가 바뀌었어요. 새로고침해서 오늘의 미션을 확인해 주세요.",
  invalid_name: "별명을 1~16자로 입력해 주세요.",
  login_required: "다시 로그인해 주세요.",
  unavailable: "마을에 연결할 수 없어요. 잠시 후 다시 시도해 주세요.",
};
const cached = () =>
  JSON.parse(
    sessionStorage.getItem("reallife_world_auth_session_v1") || "null",
  );
const incoming = new URLSearchParams(location.hash.slice(1));
let inviteCode = incoming.get("friend") ||
  sessionStorage.getItem("haedeun_invite");
if (inviteCode) sessionStorage.setItem("haedeun_invite", inviteCode);
if (incoming.has("pair")) $("pin").value = incoming.get("pair");
if (location.hash) {
  history.replaceState(null, "", location.pathname + location.search);
}
let config, state, busy = false;
$("futureGoal").replaceChildren(
  ...Array.from($("goal").options, (o) => o.cloneNode(true)),
);
$("futureMinutes").replaceChildren(
  ...Array.from($("minutes").options, (o) => o.cloneNode(true)),
);
async function call(op, body = {}) {
  const headers = { "Content-Type": "application/json" };
  let url = "/daily/api";
  if (!config.local) {
    const token = cached()?.accessToken;
    if (!token) throw Error("login_required");
    url = config.url + "/rest/v1/rpc/daily_companion";
    Object.assign(headers, {
      apikey: config.anon,
      Authorization: "Bearer " + token,
    });
  }
  const r = await fetch(url, {
    method: "POST",
    headers,
    body: JSON.stringify({ op, body }),
  });
  const data = await r.json();
  if (r.status === 401) throw Error("login_required");
  if (!r.ok) throw Error(data.error || data.message || "unavailable");
  return data;
}
function render(next) {
  state = next;
  show("welcome", false);
  show("joining", Boolean(inviteCode));
  show("profile", !state.nickname);
  show("game", Boolean(state.nickname));
  $("date").textContent = state.day.replaceAll("-", ".");
  $("charName").textContent = state.nickname || "마을 주민";
  $("growth").textContent = "Lv. " + state.level + " · 누적 " + state.xp +
    " XP";
  $("levelBar").value = state.xp % 100;
  const c = state.card;
  show("assign", !c);
  show("card", Boolean(c));
  show("preferences", Boolean(c));
  if (state.preferences?.goal) {
    $("futureGoal").value = state.preferences.goal;
    $("futureMinutes").value = state.preferences.minutes;
  }
  if (c) {
    $("title").textContent = c.title;
    $("task").textContent = c.instruction;
    $("duration").textContent = c.minutes + "분";
    $("category").textContent =
      { walk: "산책", learn: "학습", life: "생활" }[c.goal];
    show("complete", !c.done);
    show("done", c.done);
  }
  $("week").textContent = state.week.slice(5).replace("-", ".") + " 시작";
  $("ranks").replaceChildren(...state.board.map((row) => {
    const li = document.createElement("li"),
      rank = document.createElement("strong"),
      days = document.createElement("b");
    rank.textContent = row.rank + "위";
    days.textContent = row.days + "일";
    if (row.mine) li.className = "mine";
    li.append(
      rank,
      document.createTextNode(row.name + (row.mine ? " (나)" : "")),
      days,
    );
    return li;
  }));
  const days = state.board.find((r) => r.mine).days;
  $("bonus").textContent = days >= 3
    ? "✓ 이번 주 3일 보상 · 빵 1개 지급 완료"
    : "이번 주 " + (3 - days) + "일 더 실천하면 마을 가방에 빵 1개!";
}
function welcome() {
  state = null;
  show("game", false);
  show("profile", false);
  show("joining", Boolean(inviteCode) && config.local);
  show("welcome", !inviteCode || !config.local);
  show("pairForm", config.local);
  show("loginForm", !config.local);
  $("welcomeText").textContent = config.local
    ? "Mac 터미널에 표시된 연결 코드를 입력하세요. 친구 초대를 받았다면 초대 링크로 들어오세요."
    : "해든 마을에서 사용하는 계정으로 로그인하세요.";
}
async function work(fn) {
  if (busy) return;
  busy = true;
  notice("");
  document.querySelectorAll("button").forEach((b) => b.disabled = true);
  try {
    await fn();
  } catch (e) {
    if (e.message === "login_required") welcome();
    notice(
      errors[e.message] ||
        "요청을 마치지 못했어요. 연결을 확인하고 다시 시도해 주세요.",
    );
  } finally {
    busy = false;
    document.querySelectorAll("button").forEach((b) => b.disabled = false);
  }
}
const submit = (id, fn) =>
  $(id).addEventListener("submit", (e) => {
    e.preventDefault();
    work(() => fn(e));
  });
submit(
  "pairForm",
  async () => render(await call("pair", { code: $("pin").value.trim() })),
);
submit("loginForm", async (e) => {
  const signup = e.submitter?.name === "signup";
  const r = await fetch(
    config.url + "/auth/v1/" +
      (signup ? "signup" : "token?grant_type=password"),
    {
      method: "POST",
      headers: { apikey: config.anon, "Content-Type": "application/json" },
      body: JSON.stringify({
        email: $("email").value.trim(),
        password: $("pass").value,
      }),
    },
  );
  const data = await r.json();
  if (!r.ok) {
    notice(
      "로그인 정보를 확인해 주세요. 새 계정은 이메일 확인이 필요할 수 있어요.",
    );
    return;
  }
  if (!data.access_token) {
    notice("확인 메일을 열고 로그인을 마쳐 주세요.");
    return;
  }
  sessionStorage.setItem(
    "reallife_world_auth_session_v1",
    JSON.stringify({
      accessToken: data.access_token,
      email: data.user.email,
      userId: data.user.id,
    }),
  );
  $("pass").value = "";
  render(await call("state"));
});
submit(
  "profile",
  async () =>
    render(await call("profile", { nickname: $("nickname").value.trim() })),
);
submit(
  "assign",
  async () =>
    render(
      await call("assign", {
        goal: $("goal").value,
        minutes: Number($("minutes").value),
      }),
    ),
);
submit("prefForm", async () => {
  render(
    await call("preferences", {
      goal: $("futureGoal").value,
      minutes: Number($("futureMinutes").value),
    }),
  );
  $("preferences").open = false;
  notice("다음 미션에 반영할게요.");
});
submit("complete", async () => {
  const level = state.level;
  render(
    await call("complete", {
      id: state.card.id,
      feedback: $("feedback").value,
    }),
  );
  notice(
    state.level > level
      ? "레벨 업! 해든 마을 캐릭터가 Lv. " + state.level + "이 되었어요."
      : "오늘의 실천을 마을에 기록했어요.",
  );
});
$("dismiss").onclick = () => {
  inviteCode = null;
  sessionStorage.removeItem("haedeun_invite");
  if (state) render(state);
  else welcome();
  notice("");
};
$("join").onclick = () =>
  work(async () => {
    const next = await call("join", { code: inviteCode });
    inviteCode = null;
    sessionStorage.removeItem("haedeun_invite");
    render(next);
    notice("친구가 되었어요. 이번 주 실천을 함께 볼 수 있어요.");
  });
$("invite").onclick = () =>
  work(async () => {
    const { code } = await call("invite");
    $("shareUrl").value = location.origin + location.pathname + "#friend=" +
      code;
    show("share", true);
    notice(
      "24시간 동안 한 번 쓸 수 있어요. 새 초대를 만들면 이전 링크는 만료돼요.",
    );
  });
$("copy").onclick = async () => {
  try {
    await navigator.clipboard.writeText($("shareUrl").value);
    notice("초대 링크를 복사했어요.");
  } catch {
    $("shareUrl").select();
    notice("선택한 링크를 복사해서 친구에게 보내세요.");
  }
};
function tab(board) {
  show("board", board);
  show("today", !board);
  $("tabBoard").setAttribute("aria-pressed", String(board));
  $("tabToday").setAttribute("aria-pressed", String(!board));
}
$("tabToday").onclick = () => {
  tab(false);
  work(async () => render(await call("state")));
};
$("tabBoard").onclick = () => {
  tab(true);
  work(async () => render(await call("state")));
};
document.addEventListener("visibilitychange", () => {
  if (document.visibilityState === "visible" && state) {
    work(async () => render(await call("state")));
  }
});
await work(async () => {
  config = await (await fetch("/daily-config")).json();
  if (!config.local && (!config.url || !config.anon)) {
    notice("이 설치의 Mac 터미널에서 폰 미션 주소를 열어 주세요.");
    return;
  }
  try {
    render(await call("state"));
  } catch (e) {
    if (e.message !== "login_required") throw e;
    welcome();
  }
});
