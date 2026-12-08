"use client";

import type { OutdoorZoneId } from "@/world/maps/villageMap";
import {
  hasAllFivePhotos,
  GALLERY_PHOTO_TARGET,
  capturedSpotCount,
  PHOTO_SPOTS,
  type CozyExtrasState,
} from "@/world/systems/photoSpots";

interface PhotoAlbumModalProps {
  extras: CozyExtrasState;
  currentZoneId: OutdoorZoneId;
  onCaptureSpot: (spotId: string) => void;
  onGoToZone: (zoneId: OutdoorZoneId) => void;
  onClose: () => void;
}

export function PhotoAlbumModal({
  extras,
  currentZoneId,
  onCaptureSpot,
  onGoToZone,
  onClose,
}: PhotoAlbumModalProps) {
  const capturedCount = capturedSpotCount(extras);
  const galleryUnlocked = hasAllFivePhotos(extras);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4 backdrop-blur-[2px]">
      <div className="flex max-h-[88vh] w-full max-w-lg flex-col overflow-hidden rounded-3xl border-2 border-[#d9c3a3] bg-[#fffaf0] text-[#3f2818] shadow-2xl">
        <div className="flex items-center justify-between border-b border-[#ead9be] bg-[#f7ecda] px-5 py-3.5">
          <div>
            <h2 className="text-base font-bold">
              📸 해든 풍경첩 ({capturedCount}/{PHOTO_SPOTS.length})
            </h2>
            <p className="text-xs text-[#7a5d43]">
              서로 다른 다섯 곳의 풍경을 찍으면 광장에 전시판이 세워져요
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

        <div className="flex-1 space-y-3 overflow-y-auto p-4 sm:p-5">
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-amber-300 bg-amber-50/90 px-3.5 py-2.5 text-xs">
            <span className="font-bold text-[#7a4b1f]">
              {galleryUnlocked
                ? "🖼️ 5구역 완주! 해든 광장에 [해든 풍경 전시판]이 세워졌어요!"
                : `🖼️ ${GALLERY_PHOTO_TARGET - capturedCount}곳만 더 찍으면 광장 [해든 풍경 전시판] 해금!`}
            </span>
            <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-semibold text-amber-900">
              기념 사진 도감 · 교환 불가
            </span>
          </div>

          <div className="space-y-2.5">
            {PHOTO_SPOTS.map((spot) => {
              const rec = extras.capturedPhotos[spot.id];
              const isHere = currentZoneId === spot.zoneId;
              return (
                <div
                  key={spot.id}
                  className={`rounded-2xl border p-3.5 ${
                    rec
                      ? "border-emerald-300 bg-emerald-50/50"
                      : "border-[#e5d2b5] bg-white"
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-start gap-2.5">
                      <span
                        className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br text-2xl ${spot.paletteBg} ${
                          rec ? "" : "opacity-55 grayscale"
                        }`}
                      >
                        {spot.emoji}
                      </span>
                      <div>
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="text-sm font-bold text-[#3f2818]">
                            {spot.title}
                          </span>
                          <span className="rounded-full bg-[#f5e7cf] px-2 py-0.5 text-[10px] font-semibold text-[#6d5038]">
                            📍 {spot.zoneLabel}
                          </span>
                        </div>
                        <p className="mt-0.5 text-xs text-[#5c4028]">
                          {spot.caption}
                        </p>
                        {rec && (
                          <p className="mt-1 text-[11px] font-semibold text-emerald-800">
                            💬 {spot.villagerNote} ({rec.capturedKstDay} 촬영)
                          </p>
                        )}
                      </div>
                    </div>
                  </div>

                  {!rec && (
                    <div className="mt-2.5 flex justify-end">
                      {isHere ? (
                        <button
                          type="button"
                          onClick={() => onCaptureSpot(spot.id)}
                          className="rounded-xl bg-[#d97736] px-3 py-1.5 text-xs font-bold text-white hover:bg-[#b85f25]"
                        >
                          📸 여기서 찰칵! 찍기
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => {
                            onGoToZone(spot.zoneId);
                            onClose();
                          }}
                          className="rounded-xl bg-[#529b79] px-3 py-1.5 text-xs font-bold text-white hover:bg-[#418464]"
                        >
                          📍 {spot.zoneLabel}
                          {spot.zoneLabel.endsWith("로") ? "로 이동" : "으로 이동"}
                        </button>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}
