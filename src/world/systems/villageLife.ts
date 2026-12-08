// Each activity remembers today's choices and the previous completed visit.
export const activityNames = {
  diner: "심야 식당",
  radio: "마을 라디오 DJ",
  dream: "산책이 된 꿈",
} as const;
export type Activity = keyof typeof activityNames;
export const activities = Object.keys(activityNames) as Activity[];
export interface Visit {
  day: string;
  picks: number[];
}
export type Diary = Partial<Record<Activity, Visit[]>>;
export const tunes = ["첫차 왈츠", "비 갠 창가", "별의 자장가"];
const listeners = [
  "새벽 첫차를 모는 민수",
  "반죽이 부풀길 기다리는 소라",
  "야간 작업 중인 도윤",
];
const guests = ["역장 민수", "제빵사 소라", "목수 도윤"];
const ingredients = ["당근", "생선", "버섯"];
const methods = ["노릇하게 굽기", "약한 불에 졸이기", "맑은 국 끓이기"];
const dishes = [
  ["당근구이", "당근조림", "당근 맑은국"],
  ["생선구이", "생선조림", "생선 맑은국"],
  ["버섯구이", "버섯조림", "버섯 맑은국"],
];
const orders = [
  "민수: “첫차를 기다리며 먹던 바다 냄새 나는 맑은 국, 기억나?”",
  "소라: “흙에서 뽑은 주황빛 채소를 달큰하고 부드럽게 먹고 싶어.”",
  "도윤: “숲 향기가 나는 걸 겉만 바삭하게 구워 주면 좋겠어.”",
];
const memories = ["새소리", "빗방울", "가로등 불빛"];
const trails = [
  ["깃털을 따라 둥지로", "어미 새에게 휘파람 불기"],
  ["물살을 따라 징검다리로", "연잎을 띄워 건너기"],
  ["불빛을 따라 골목으로", "그림자를 등불에 겹치기"],
];

export function promptFor(id: Activity, p: number[]) {
  const step = p.length;
  switch (id) {
    case "diner":
      if (!step)
        return {
          line: "마지막 불을 켰다. 누구의 주문을 받을까?",
          options: guests,
        };
      if (step === 1) return { line: orders[p[0]], options: ingredients };
      return {
        line: ingredients[p[1]] + " 손질을 마쳤다. 어떻게 조리할까?",
        options: methods,
      };
    case "radio":
      const letters = [
        "민수: “빈 첫차에서 방송이 들리면 첫 승객을 태운 것 같아.”",
        "소라: “빵이 부푸는 동안 가게는 조용해. 음악이 들렸으면 좋겠어.”",
        "도윤: “의자를 다 짜면 누군가를 앉혀 두고 같이 한 곡 듣고 싶네.”",
      ];
      if (step < 2)
        return {
          line: step
            ? letters[p[0]] + " 한 통 더 읽을 시간이 있다."
            : "생방송 시작! 첫 사연을 고르자.",
          options: listeners,
        };
      return {
        line: letters[p[1]] + " 두 사연을 이어 줄 마지막 곡은?",
        options: tunes,
      };
    case "dream":
      if (!step)
        return {
          line: "오늘 걸으며 가장 기억에 남은 것을 골라 주세요.",
          options: memories,
        };
      if (step === 1)
        return {
          line: memories[p[0]] + " 속에서 작은 발자국이 갈라진다. 어느 길일까?",
          options: trails.map((t) => t[0]),
        };
      return {
        line: trails[p[0]][0] + " 다다랐다. 친구를 어떻게 도울까?",
        options: trails.map((t) => t[1]),
      };
  }
}

export function feedback(
  id: Activity,
  picks: number[],
  index: number,
): string | undefined {
  if (id === "radio" && picks.length === 1 && picks[0] === index)
    return "이미 소개한 사연이에요. 다른 주민에게 마이크를 건네 보세요.";
  if (id === "dream" && picks.length && picks[0] !== index)
    return "발자국이 흐려졌어요. 산책에서 기억한 풍경을 찾아보세요.";
}

export function resultFor(id: Activity, picks: number[]) {
  const [a, b, c] = picks;
  if (id === "diner") {
    const dish = dishes[b][c];
    const matched = b === [1, 0, 2][a] && c === [2, 1, 0][a];
    return {
      title: dish,
      scene:
        guests[a] +
        (matched
          ? "의 눈이 커졌다. “바로 그 맛이야. 다음번에도 부탁해!”"
          : "가 천천히 한 술 뜬다. “이런 맛도 있었네. 다음엔 내 이야기를 조금 더 들어 줘.”"),
      echo:
        guests[a] +
        (matched
          ? "가 단골 자리에 앉는다. “늘 먹던 " + dish + ", 오늘도 될까?”"
          : "가 지난번 " + dish + " 이야기를 꺼내며 새 주문을 기다린다."),
    };
  }
  if (id === "radio")
    return {
      title: tunes[c],
      scene:
        listeners[a] +
        "와 " +
        listeners[b] +
        "에게 「" +
        tunes[c] +
        "」을 띄웠다.",
      echo:
        "빵집 라디오에서 「" +
        tunes[c] +
        "」이 다시 흐른다. 소라가 반죽을 두드리며 박자를 맞춘다.",
    };
  const tokens = ["새 깃털", "연잎 배", "종이 등불"];
  return {
    title: tokens[a],
    scene:
      "작은 발자국이 집까지 이어졌다. 베개 곁에 " +
      tokens[a] +
      " 하나가 놓여 있다.",
    echo:
      "아침 햇살에 " +
      tokens[a] +
      " 그림자가 비친다. 산책에서 만난 " +
      memories[a] +
      "가 꿈과 이어졌다.",
  };
}

const isDay = (value: unknown): value is string =>
  typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value);
export function readDiary(raw: string | null): Diary {
  const diary: Diary = {};
  try {
    const saved = JSON.parse(raw ?? "{}");
    for (const id of activities) {
      if (!Array.isArray(saved?.[id])) continue;
      const visits: Visit[] = [];
      for (const visit of saved[id]) {
        if (
          !isDay(visit?.day) ||
          !Array.isArray(visit.picks) ||
          !visit.picks.length ||
          visit.picks.length > 3
        )
          continue;
        const valid = visit.picks.every(
          (n: number, i: number) =>
            Number.isInteger(n) &&
            n >= 0 &&
            n < 3 &&
            !feedback(id, visit.picks.slice(0, i), n),
        );
        if (valid && !visits.some((v) => v.day === visit.day))
          visits.push({ day: visit.day, picks: visit.picks });
      }
      diary[id] = visits.sort((a, b) => b.day.localeCompare(a.day)).slice(0, 2);
    }
  } catch {
    /* An interrupted browser write can be replaced on the next choice. */
  }
  return diary;
}

export function lastVisit(diary: Diary, id: Activity, day: string) {
  return diary[id]?.find((v) => v.day < day && v.picks.length === 3);
}

export function choose(
  diary: Diary,
  id: Activity,
  day: string,
  expected: number[],
  index: number,
): Diary {
  const visits = diary[id] ?? [];
  const picks = visits.find((v) => v.day === day)?.picks ?? [];
  if (
    !isDay(day) ||
    visits.some((v) => v.day > day) ||
    picks.join() !== expected.join() ||
    picks.length >= 3 ||
    !Number.isInteger(index) ||
    index < 0 ||
    index > 2 ||
    feedback(id, picks, index)
  )
    return diary;
  const previous = lastVisit(diary, id, day);
  return {
    ...diary,
    [id]: [{ day, picks: [...picks, index] }, ...(previous ? [previous] : [])],
  };
}
