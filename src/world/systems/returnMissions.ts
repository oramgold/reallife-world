import type { OutdoorZoneId } from "../maps/villageMap";

export type StoryId = "ticket" | "bath" | "stars";
export const PLAZA = "haedeun-town-2d";
interface Ending {
  recipient: string;
  keepsake: string;
  scene: string;
  reply: string;
}
interface Story {
  title: string;
  request: string;
  place: string;
  zone: OutdoorZoneId;
  clue: string;
  tools: string[];
  endings: [Ending, Ending];
}
export const STORIES: Record<StoryId, Story> = {
  ticket: {
    title: "막차에 남은 봉투",
    place: "별빛역",
    zone: "starlight-station-2d",
    request:
      "역장 민수가 막차 좌석에서 주소가 지워진 봉투를 주웠다. 어느 가게로 가던 편지였을까?",
    clue: "봉투에 밀가루 손자국이 있다. 쪽지에는 “첫 빵을 꺼낼 때 이 종을 울려 줘”라고 적혀 있다.",
    tools: ["목공방 소인", "빵집 소인", "어시장 소인"],
    endings: [
      {
        recipient: "소라에게 조용히 건네기",
        keepsake: "밀가루 묻은 편지",
        scene: "소라가 글씨를 알아본다. 문을 열기 전, 혼자 종을 한 번 울린다.",
        reply:
          "오늘 첫 빵은 할머니가 알려 준 모양으로 구웠어. 네 몫도 창가에 남겨 뒀어. — 소라",
      },
      {
        recipient: "민수와 첫차 배달하기",
        keepsake: "첫차 우편 소인",
        scene:
          "민수가 첫차 우편칸에 봉투를 싣는다. 승객들이 빵집 앞까지 한 손씩 건넨다.",
        reply:
          "오늘은 역 우편함에 편지가 세 통이나 왔어. 첫차에 우편 자리를 하나 마련했단다. — 민수",
      },
    ],
  },
  bath: {
    title: "온천의 마지막 손님",
    place: "벚꽃 온천",
    zone: "sakura-onsen-2d",
    request:
      "하나가 늦게 도착할 손님을 위해 족욕탕을 부탁했다. 세 국자 안에 물을 42도로 맞춰 보자.",
    clue: "지금 물은 50도. 샘물은 한 국자에 6도를 낮추고, 뜨거운 물은 4도를 높인다.",
    tools: ["샘물 붓기 −6°", "온천수 붓기 +4°"],
    endings: [
      {
        recipient: "야근한 목수에게 자리 내주기",
        keepsake: "삼나무 족욕패",
        scene:
          "도윤이 연장을 내려놓고 두 발을 담근다. 물결 사이로 삼나무 향이 난다.",
        reply:
          "발이 가벼워져서 오늘은 탕 옆에 앉을 작은 의자를 짰어. 첫 자리는 네 거야. — 도윤",
      },
      {
        recipient: "막차 손님들을 함께 부르기",
        keepsake: "벚꽃 수건",
        scene:
          "마지막 버스에서 내린 손님들이 나란히 발을 담근다. 하나가 수건을 한 장 더 꺼낸다.",
        reply:
          "어젯밤 손님들이 수건을 개고 가셨더라. 늦게 오는 이들을 위해 등을 켜 두려고 해. — 하나",
      },
    ],
  },
  stars: {
    title: "등대가 잊은 별자리",
    place: "달빛 언덕",
    zone: "moonlight-hill-2d",
    request:
      "하늘의 낡은 별지도에 길 하나가 지워졌다. 언덕에서 세 별을 차례로 이어 불빛을 되찾자.",
    clue: "하늘의 메모 “돛을 먼저 펴고, 노를 저어, 마지막엔 닻을 내려.”",
    tools: ["닻별", "돛별", "노별"],
    endings: [
      {
        recipient: "어부에게 항로 그려 주기",
        keepsake: "조개 나침반",
        scene:
          "하늘이 별길을 뱃전에 새긴다. 포구에서 작은 배 한 척이 불을 깜빡인다.",
        reply:
          "안개가 걷히자 네가 그린 닻별이 보였어. 그 별을 따라 무사히 돌아왔단다. — 포구에서",
      },
      {
        recipient: "아이들과 천장에 별 그리기",
        keepsake: "야광 별엽서",
        scene:
          "광장 천막에 별 세 개가 반짝인다. 아이들이 자기만의 배 이름을 외친다.",
        reply:
          "오늘 천막에는 별이 하나 더 생겼어. 아이들이 네 이름을 붙였대. — 하늘",
      },
    ],
  },
};
export const storyIds = Object.keys(STORIES) as StoryId[];
export interface Run {
  id: StoryId;
  moves: number[];
  solved: boolean;
}
export interface Memory {
  id: StoryId;
  ending: 0 | 1;
  day: string;
}
export interface Journal {
  run: Run | null;
  memories: Memory[];
}
export const emptyJournal: Journal = { run: null, memories: [] };

export function temperature(moves: number[]) {
  return moves.reduce((degrees, move) => degrees + (move === 0 ? -6 : 4), 50);
}
function solved(id: StoryId, moves: number[]) {
  if (id === "ticket") return moves.length === 1 && moves[0] === 1;
  if (id === "bath") return moves.length === 3 && temperature(moves) === 42;
  return moves.join(",") === "1,2,0";
}

export function tryMove(
  run: Run,
  zone: OutdoorZoneId | null,
  index: number,
): { run: Run; hint: string } {
  const story = STORIES[run.id];
  if (
    run.solved ||
    zone !== story.zone ||
    !Number.isInteger(index) ||
    !story.tools[index]
  )
    return { run, hint: "" };
  const moves = [...run.moves, index];
  if (solved(run.id, moves))
    return { run: { ...run, moves, solved: true }, hint: "" };
  if (run.id === "ticket")
    return {
      run,
      hint: "그 가게에서는 첫 빵을 굽지 않아. 손자국과 쪽지를 다시 살펴보자.",
    };
  if (run.id === "bath" && moves.length === 3)
    return {
      run: { ...run, moves: [] },
      hint: `${temperature(moves)}도였어. 새 물 50도로 다시 시작하자.`,
    };
  if (
    run.id === "stars" &&
    ![1, 2, 0].slice(0, moves.length).every((n, i) => moves[i] === n)
  ) {
    return {
      run: { ...run, moves: [] },
      hint: "별빛이 흩어졌다. 돛을 펴는 별부터 다시 이어 보자.",
    };
  }
  return { run: { ...run, moves }, hint: "" };
}

export function finish(
  journal: Journal,
  zone: OutdoorZoneId | null,
  ending: 0 | 1,
  day: string,
): Journal {
  const run = journal.run;
  if (!run?.solved || zone !== PLAZA || !/^\d{4}-\d{2}-\d{2}$/.test(day))
    return journal;
  const known = journal.memories.some(
    (m) => m.id === run.id && m.ending === ending,
  );
  return {
    run: null,
    memories: known
      ? journal.memories
      : [...journal.memories, { id: run.id, ending, day }],
  };
}

export function readJournal(raw: string | null): Journal {
  try {
    const data = JSON.parse(raw ?? "null");
    if (!data || !Array.isArray(data.memories)) return emptyJournal;
    const memories: Memory[] = [];
    for (const m of data.memories) {
      if (
        m &&
        storyIds.includes(m.id) &&
        [0, 1].includes(m.ending) &&
        typeof m.day === "string" &&
        /^\d{4}-\d{2}-\d{2}$/.test(m.day) &&
        !memories.some(
          (entry) => entry.id === m.id && entry.ending === m.ending,
        )
      )
        memories.push(m);
    }
    const r = data.run;
    let run: Run | null = null;
    if (
      r &&
      storyIds.includes(r.id) &&
      Array.isArray(r.moves) &&
      r.moves.length <= 3
    ) {
      run = { id: r.id, moves: [], solved: false };
      for (const move of r.moves)
        run = tryMove(run, STORIES[run.id].zone, move).run;
    }
    return { run, memories };
  } catch {
    return emptyJournal;
  }
}
