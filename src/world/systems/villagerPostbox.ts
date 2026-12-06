import type { FirstTenState } from "./firstTenMin";

export interface PostboxStamp {
  id: string;
  emoji: string;
  title: string;
  from: string;
}

export const POSTBOX_STAMPS: PostboxStamp[] = [
  { id: "stamp_soup", emoji: "🍲", title: "따뜻한 수프 우표", from: "소라" },
  { id: "stamp_lantern", emoji: "🏮", title: "달빛 등불 우표", from: "도윤" },
  { id: "stamp_pine", emoji: "🌲", title: "솔숲 바람 우표", from: "연우" },
  { id: "stamp_shell", emoji: "🐚", title: "조개 반사경 우표", from: "도윤" },
  { id: "stamp_tea", emoji: "☕", title: "달빛 다과 우표", from: "소라" },
  { id: "stamp_star", emoji: "🎐", title: "별빛 우정 우표", from: "촌장 해든" },
];

export interface LetterReplyOption {
  id: string;
  label: string;
  villagerResponse: string;
}

export interface DailyVillagerLetter {
  id: string;
  sender: string;
  senderEmoji: string;
  title: string;
  body: string;
  memoryTag: string | null;
  stampId: string;
  replies: LetterReplyOption[];
}

export interface PostboxReplyRecord {
  letterId: string;
  replyId: string;
  stampId: string;
}

export interface PostboxState {
  repliedDays: Record<string, PostboxReplyRecord>;
  unlockedStamps: string[];
}

export const INITIAL_POSTBOX_STATE: PostboxState = {
  repliedDays: {},
  unlockedStamps: [],
};

const STORAGE_KEY = "vica_play_02_postbox_v1";

export function loadPostboxState(): PostboxState {
  if (typeof window === "undefined") return { ...INITIAL_POSTBOX_STATE };
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return { ...INITIAL_POSTBOX_STATE };
    const parsed = JSON.parse(raw) as Partial<PostboxState>;
    const validStampIds = new Set(POSTBOX_STAMPS.map((s) => s.id));
    const unlockedStamps = Array.isArray(parsed.unlockedStamps)
      ? Array.from(
          new Set(
            parsed.unlockedStamps.filter(
              (id): id is string => typeof id === "string" && validStampIds.has(id)
            )
          )
        )
      : [];
    const repliedDays: Record<string, PostboxReplyRecord> = {};
    if (parsed.repliedDays && typeof parsed.repliedDays === "object") {
      for (const [day, rec] of Object.entries(parsed.repliedDays)) {
        if (
          /^\d{4}-\d{2}-\d{2}$/.test(day) &&
          rec &&
          typeof rec.letterId === "string" &&
          typeof rec.replyId === "string" &&
          typeof rec.stampId === "string"
        ) {
          repliedDays[day] = {
            letterId: rec.letterId,
            replyId: rec.replyId,
            stampId: rec.stampId,
          };
        }
      }
    }
    return { repliedDays, unlockedStamps };
  } catch {
    return { ...INITIAL_POSTBOX_STATE };
  }
}

export function savePostboxState(next: PostboxState): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
  } catch {
    // ignore storage errors
  }
}

function dayHash(kstDay: string): number {
  let h = 0;
  for (let i = 0; i < kstDay.length; i += 1) {
    h = (h * 31 + kstDay.charCodeAt(i)) >>> 0;
  }
  return h;
}

export function hasUnreadLetterToday(
  state: PostboxState,
  todayKst: string
): boolean {
  if (!todayKst) return false;
  return !state.repliedDays[todayKst];
}

export function hasFriendshipGarland(state: PostboxState): boolean {
  return state.unlockedStamps.length >= 3;
}

export function getDailyVillagerLetter(
  todayKst: string,
  firstTen: FirstTenState
): DailyVillagerLetter {
  const builtPlazaProp = firstTen.step === "day1_done" || firstTen.step === "day2_done";
  const hasFeast =
    (builtPlazaProp && firstTen.branch === "feast") || firstTen.completedBranches.includes("feast");
  const hasLantern =
    (builtPlazaProp && firstTen.branch === "lantern_path") ||
    firstTen.completedBranches.includes("lantern_path");
  const hasRealLife = firstTen.realLifeConnectedCount > 0;

  const pool: DailyVillagerLetter[] = [
    {
      id: "letter_sora_soup",
      sender: "소라",
      senderEmoji: "🍲",
      title: hasFeast
        ? "어제 잔치상 향기가 강변까지 퍼졌대요!"
        : "해든 광장에 따뜻한 냄새가 피어올라요",
      body: hasFeast
        ? "광장에 함께 차린 잔치상 덕분에 아침부터 주민들이 모여 수프를 나눠 마셨어요. 오늘도 잠깐 들러 숨 돌리고 가요!"
        : "강변 시장에서 갓 딴 허브로 수프를 끓이고 있어요. 바쁜 하루라도 잠깐 해든 광장에 들러 쉬어가면 좋겠어요.",
      memoryTag: hasFeast
        ? "🍲 소라의 첫 잔치상 기억 반영"
        : hasRealLife
          ? `🌍 현실 연결 ${firstTen.realLifeConnectedCount}일째 기억 반영`
          : null,
      stampId: "stamp_soup",
      replies: [
        {
          id: "reply_soup_warm",
          label: "🍲 따뜻한 수프 한 그릇 나누고 싶어요",
          villagerResponse: "소라: 헤헤, 제일 따뜻한 국자로 듬뿍 떠둘게요!",
        },
        {
          id: "reply_soup_herb",
          label: "🌿 강변 시장 허브 향이 참 좋았어요",
          villagerResponse: "소라: 맞죠! 다음엔 새 허브 레시피도 같이 찾아봐요.",
        },
        {
          id: "reply_soup_rest",
          label: "☕ 현실에서도 물 한 잔 챙길게요",
          villagerResponse: "소라: 그게 제일 좋아요! 몸 챙기는 게 최고예요.",
        },
      ],
    },
    {
      id: "letter_doyun_lantern",
      sender: "도윤",
      senderEmoji: "🏮",
      title: hasLantern
        ? "광장 등불길이 달빛 언덕에서도 보였어!"
        : "오늘 저녁 광장 불빛을 준비하고 있어",
      body: hasLantern
        ? "네가 맞춘 각도 그대로 등불길을 켰더니 해변 산책로까지 은은하게 비추더라. 밤길 산책하는 주민들이 다 좋아해!"
        : "해변에서 반짝이는 조개 반사경을 주웠어. 저녁에 광장 불을 켤 때 같이 보면 더 예쁠 거야.",
      memoryTag: hasLantern
        ? "✨ 도윤의 첫 등불길 기억 반영"
        : hasRealLife
          ? `🌍 현실 연결 ${firstTen.realLifeConnectedCount}일째 기억 반영`
          : null,
      stampId: "stamp_lantern",
      replies: [
        {
          id: "reply_lantern_bright",
          label: "✨ 광장 불빛이 정말 포근해요",
          villagerResponse: hasLantern ? "도윤: 네가 도와준 덕분이야! 내일도 환하게 켜둘게." : "도윤: 오늘 저녁에도 환하게 켜둘게.",
        },
        {
          id: "reply_lantern_hill",
          label: "🔭 달빛 언덕에서 다시 보고 싶어요",
          villagerResponse: "도윤: 좋지! 언덕 표지석 앞에서 기다리고 있을게.",
        },
        {
          id: "reply_lantern_stretch",
          label: "🌤️ 현실에서도 하늘 한번 볼게요",
          villagerResponse: "도윤: 좋아, 눈도 쉬고 어깨도 쭉 펴줘!",
        },
      ],
    },
    {
      id: "letter_yeonwoo_pine",
      sender: "연우",
      senderEmoji: "🌲",
      title: "솔숲 바람에 작은 편지를 띄워 보냅니다",
      body:
        firstTen.plazaWarmthCount > 0
          ? `광장 온기가 ${firstTen.plazaWarmthCount}일째 쌓였다는 소식을 들었어요. 솔숲 오솔길에도 버섯 향이 가득하답니다.`
          : "솔숲 아침 공기가 아주 맑아요. 광장 산책하다가 잠깐 솔숲 바람도 쐬러 오세요.",
      memoryTag:
        firstTen.plazaWarmthCount > 0
          ? `🧡 광장 온기 ${firstTen.plazaWarmthCount}일째 기억 반영`
          : null,
      stampId: "stamp_pine",
      replies: [
        {
          id: "reply_pine_walk",
          label: "🌲 솔숲 오솔길 걸어볼게요",
          villagerResponse: "연우: 천천히 걸으면 숨겨진 솔방울도 보일 거예요.",
        },
        {
          id: "reply_pine_tea",
          label: "🍵 솔잎차 한 잔 생각나네요",
          villagerResponse: "연우: 다음에 오시면 따뜻한 솔잎차 내어드릴게요.",
        },
        {
          id: "reply_pine_thanks",
          label: "💌 편지 고마워요, 연우님!",
          villagerResponse: "연우: 답장 받아서 기뻐요. 오늘도 평온한 하루 되세요.",
        },
      ],
    },
    {
      id: "letter_doyun_shell",
      sender: "도윤",
      senderEmoji: "🐚",
      title: "해변 산책로에서 반짝이는 조개를 찾았어",
      body: "파도가 밀려온 자리에 유난히 반짝이는 조개껍데기가 놓여 있길래 우표로 만들어 봤어. 광장 우표첩에 꼭 모아봐!",
      memoryTag: hasLantern ? "🐚 해변 산책로 단서 기억 반영" : null,
      stampId: "stamp_shell",
      replies: [
        {
          id: "reply_shell_keep",
          label: "🐚 우표첩에 소중히 넣을게요",
          villagerResponse: "도윤: 3개 모으면 광장에 우정 가랜드도 걸린대!",
        },
        {
          id: "reply_shell_beach",
          label: "🌊 해변 산책로 또 가볼게요",
          villagerResponse: "도윤: 파도 소리 들으면서 쉬면 기분이 확 풀려.",
        },
        {
          id: "reply_shell_light",
          label: "✨ 반사경으로 빛놀이 해봐요",
          villagerResponse: "도윤: 오, 다음엔 광장 분수대에 빛을 비춰보자!",
        },
      ],
    },
    {
      id: "letter_sora_tea",
      sender: "소라",
      senderEmoji: "☕",
      title: "달빛 아래 작은 다과회를 준비 중이에요",
      body: hasRealLife
        ? `현실에서도 ${firstTen.realLifeConnectedCount}일째 스스로를 챙기고 있군요! 그 따뜻한 기운으로 오늘 광장 다과회가 더 포근해졌어요.`
        : "차분한 음악 틀어두고 따뜻한 차를 우려뒀어요. 잠깐이라도 들러서 쉬어가요!",
      memoryTag: hasRealLife
        ? `🌍 현실 연결 ${firstTen.realLifeConnectedCount}일째 기억 반영`
        : null,
      stampId: "stamp_tea",
      replies: [
        {
          id: "reply_tea_join",
          label: "☕ 달빛 다과회 꼭 들를게요",
          villagerResponse: "소라: 제일 편한 자리로 비워둘게요!",
        },
        {
          id: "reply_tea_cookie",
          label: "🥐 당근 빵도 같이 나누면 좋겠어요",
          villagerResponse: "소라: 와, 당근 빵이랑 차 조합은 반칙이죠!",
        },
        {
          id: "reply_tea_cheer",
          label: "🧡 소라님 덕분에 마을이 따뜻해요",
          villagerResponse: "소라: 저야말로 매일 들러줘서 고마워요!",
        },
      ],
    },
    {
      id: "letter_mayor_star",
      sender: "촌장 해든",
      senderEmoji: "🎐",
      title: "해든 마을이 당신 덕분에 조금씩 달라지고 있어요",
      body: "작은 선택 하나가 광장의 풍경을 바꾸고, 그 풍경이 다시 주민들의 하루를 바꾼답니다. 오늘도 해든 마을에 와줘서 고마워요.",
      memoryTag:
        firstTen.completedBranches.length > 0
          ? `🏘️ 완료한 주민 이야기 ${firstTen.completedBranches.length}개 반영`
          : null,
      stampId: "stamp_star",
      replies: [
        {
          id: "reply_star_tomorrow",
          label: "🌅 내일도 해든 마을에 들를게요",
          villagerResponse: "촌장 해든: 언제든 편하게 돌아오세요. 광장 불을 켜둘게요!",
        },
        {
          id: "reply_star_friends",
          label: "💬 주민들 이야기가 더 궁금해요",
          villagerResponse: "촌장 해든: 매일 우체통에 새 소식이 도착할 거예요.",
        },
        {
          id: "reply_star_garland",
          label: "🎐 광장 우정 가랜드 기대돼요",
          villagerResponse: "촌장 해든: 우표 3개가 모이면 광장 하늘이 반짝일 거예요!",
        },
      ],
    },
  ];

  // Pick deterministically by KST day, prioritizing letters whose stamp isn't unlocked yet when possible
  const idx = dayHash(todayKst || "2026-12-05") % pool.length;
  return pool[idx];
}

export function submitLetterReply(
  prev: PostboxState,
  todayKst: string,
  letter: DailyVillagerLetter,
  replyId: string
): {
  next: PostboxState;
  responseText: string | null;
  unlockedNewGarland: boolean;
} {
  if (!todayKst || prev.repliedDays[todayKst]) {
    return { next: prev, responseText: null, unlockedNewGarland: false };
  }
  const reply = letter.replies.find((r) => r.id === replyId);
  if (!reply) {
    return { next: prev, responseText: null, unlockedNewGarland: false };
  }

  const hadGarlandBefore = hasFriendshipGarland(prev);
  const unlockedStamps = prev.unlockedStamps.includes(letter.stampId)
    ? prev.unlockedStamps
    : [...prev.unlockedStamps, letter.stampId];

  const next: PostboxState = {
    repliedDays: {
      ...prev.repliedDays,
      [todayKst]: {
        letterId: letter.id,
        replyId: reply.id,
        stampId: letter.stampId,
      },
    },
    unlockedStamps,
  };

  const unlockedNewGarland = !hadGarlandBefore && hasFriendshipGarland(next);
  return {
    next,
    responseText: reply.villagerResponse,
    unlockedNewGarland,
  };
}
