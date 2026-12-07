"use client";

import type { OutdoorZoneId } from "@/world/maps/villageMap";

interface WorldMapModalProps {
  currentZoneId: OutdoorZoneId;
  onSelectZone: (zoneId: OutdoorZoneId) => void;
  onOpenO2oMissions: () => void;
  onClose: () => void;
}

const ZONE_CARDS: Record<
  OutdoorZoneId,
  {
    emoji: string;
    name: string;
    direction: string;
    highlights: string;
    bg: string;
  }
> = {
  "moonlight-hill-2d": {
    emoji: "🏕️",
    name: "달빛 언덕 캠핑장",
    direction: "북쪽 (N)",
    highlights: "별빛 전망대 · 캠프파이어 · 현실 산책 미션 게시판",
    bg: "from-indigo-50 to-amber-50 border-indigo-200",
  },
  "riverside-market-2d": {
    emoji: "🏮",
    name: "강변 시장 거리",
    direction: "서쪽 (W)",
    highlights: "O2O 팝업 부스 · 강변 낚시 부두 · 로컬 장터",
    bg: "from-orange-50 to-amber-50 border-orange-200",
  },
  "haedeun-town-2d": {
    emoji: "🏘️",
    name: "해든 마을 광장",
    direction: "중앙 (HUB)",
    highlights: "마이홈 · 공방 · 텃밭 · 강변 낚시터 · 주민 4인",
    bg: "from-emerald-50 to-amber-50 border-emerald-300",
  },
  "pine-forest-2d": {
    emoji: "🌲",
    name: "솔숲 채집길",
    direction: "동쪽 (E)",
    highlights: "단단한 원목 · 솔숲 버섯 채집 · 숲속 산책",
    bg: "from-lime-50 to-emerald-50 border-lime-300",
  },
  "coastal-walk-2d": {
    emoji: "🐚",
    name: "해변 산책로",
    direction: "남쪽 (S)",
    highlights: "바다 낚시 부두 · 모래사장 조개 채집 · 파도 벤치",
    bg: "from-sky-50 to-cyan-50 border-sky-300",
  },
  "sakura-onsen-2d": {
    emoji: "♨️",
    name: "옆 동네 · 벚꽃 온천 마을",
    direction: "북동쪽 (NE · 옆 동네)",
    highlights: "노천 온천 족욕 · 유자차 가판대 · 옆 동네 주민과 이웃",
    bg: "from-pink-50 to-rose-50 border-pink-300",
  },
  "starlight-station-2d": {
    emoji: "🚂",
    name: "옆 동네 · 별빛 기차역 야시장",
    direction: "남동쪽 (SE · 옆 동네)",
    highlights: "별빛 꼬마열차 · 오늘의 포춘쿠키 · 야시장 간식 골목",
    bg: "from-indigo-50 to-violet-50 border-indigo-300",
  },
};

export function WorldMapModal({
  currentZoneId,
  onSelectZone,
  onOpenO2oMissions,
  onClose,
}: WorldMapModalProps) {
  const renderCard = (zoneId: OutdoorZoneId) => {
    const z = ZONE_CARDS[zoneId];
    const isHere = currentZoneId === zoneId;
    return (
      <button
        type="button"
        onClick={() => {
          onSelectZone(zoneId);
          onClose();
        }}
        className={`flex flex-col items-start rounded-2xl border-2 bg-gradient-to-br p-3 text-left transition hover:scale-[1.02] active:scale-[0.98] ${
          z.bg
        } ${isHere ? "ring-2 ring-[#529b79] ring-offset-1" : ""}`}
      >
        <div className="flex w-full items-center justify-between">
          <span className="text-lg">{z.emoji}</span>
          <span
            className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
              isHere
                ? "bg-[#529b79] text-white"
                : "bg-white/80 text-[#6d5038]"
            }`}
          >
            {isHere ? "📍 현재 위치" : z.direction}
          </span>
        </div>
        <div className="mt-1 text-xs font-bold text-[#3f2818]">{z.name}</div>
        <div className="mt-0.5 text-[10px] leading-snug text-[#6d5038]">
          {z.highlights}
        </div>
      </button>
    );
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4 backdrop-blur-[2px]">
      <div className="flex max-h-[90vh] w-full max-w-2xl flex-col overflow-hidden rounded-3xl border-2 border-[#d9c3a3] bg-[#fffaf0] text-[#3f2818] shadow-2xl">
        <div className="flex items-center justify-between border-b border-[#ead9be] bg-[#f7ecda] px-5 py-3.5">
          <div>
            <h2 className="text-base font-bold">🗺️ 해든 월드 전체 지도 (5개 구역)</h2>
            <p className="text-xs text-[#7a5d43]">
              원하는 구역을 탭하면 바로 이동합니다. 광장 사방 포털로 걸어서도 이동할 수 있어요!
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl border border-[#d9c3a3] bg-white px-3 py-1 text-xs font-semibold hover:bg-[#fcf2e0]"
          >
            닫기
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-5">
          {/* 3x3 Cross-Shaped World Map Grid */}
          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
            <div className="hidden sm:block" />
            {renderCard("moonlight-hill-2d")}
            {renderCard("sakura-onsen-2d")}

            {renderCard("riverside-market-2d")}
            {renderCard("haedeun-town-2d")}
            {renderCard("pine-forest-2d")}

            <div className="hidden sm:block" />
            {renderCard("coastal-walk-2d")}
            {renderCard("starlight-station-2d")}
          </div>

          <div className="mt-4 flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-amber-300 bg-amber-50 px-4 py-3">
            <div className="text-xs text-amber-950">
              <strong>🌍 현실 ↔ 해든 마을 양방향 미션:</strong> 밖에서 산책·카페·식사 미션을 완료하면 현실 스탬프와 캐릭터 보상을 동시에 받아요!
            </div>
            <button
              type="button"
              onClick={() => {
                onClose();
                onOpenO2oMissions();
              }}
              className="rounded-xl bg-amber-500 px-3 py-1.5 text-xs font-bold text-white hover:bg-amber-600"
            >
              🌍 현실 미션 열기
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
