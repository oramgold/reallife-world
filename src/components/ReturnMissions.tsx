"use client";

import { useEffect, useState } from "react";
import type { OutdoorZoneId } from "@/world/maps/villageMap";
import {
  PLAZA,
  STORIES,
  emptyJournal,
  finish,
  readJournal,
  storyIds,
  temperature,
  tryMove,
} from "@/world/systems/returnMissions";
import type { Journal } from "@/world/systems/returnMissions";

interface Props {
  homeId: string;
  zone: OutdoorZoneId | null;
  day: string;
  moving: boolean;
  travel: (zone: OutdoorZoneId) => void;
}
const button =
  "rounded-lg border border-[#b8a48b] bg-white px-3 py-2 text-left font-semibold text-[#493222] disabled:opacity-50";
const temporaryJournals = new Map<string, Journal>();

function useJournal(homeId: string) {
  const key = "vica_return_stories_v1:" + homeId;
  const [journal, setJournal] = useState<Journal>(() => {
    if (temporaryJournals.has(key)) return temporaryJournals.get(key)!;
    try {
      return readJournal(localStorage.getItem(key));
    } catch {
      return emptyJournal;
    }
  });

  const [storageError, setStorageError] = useState(false);
  useEffect(() => {
    function sync(event: StorageEvent) {
      if (event.key === key || event.key === null) {
        temporaryJournals.delete(key);
        setJournal(readJournal(event.newValue));
      }
    }
    window.addEventListener("storage", sync);
    return () => window.removeEventListener("storage", sync);
  }, [key]);
  function save(next: Journal) {
    setJournal(next);
    try {
      localStorage.setItem(key, JSON.stringify(next));
      temporaryJournals.delete(key);
      setStorageError(false);
    } catch {
      temporaryJournals.set(key, next);
      setStorageError(true);
    }
  }
  return { journal, save, storageError };
}

export function MissionReminder({
  homeId,
  open,
}: {
  homeId: string;
  open: () => void;
}) {
  const { journal } = useJournal(homeId);
  if (!journal.run) return null;
  const { id, solved } = journal.run;
  return (
    <button
      className={button + " pointer-events-auto self-start bg-amber-50 text-xs"}
      onClick={open}
    >
      {solved ? "광장에 소식 전하기" : STORIES[id].title + " 계속하기"}
    </button>
  );
}

export function ReturnMissions({ homeId, zone, day, moving, travel }: Props) {
  const { journal, save, storageError } = useJournal(homeId);
  const [hint, setHint] = useState("");
  const run = journal.run;
  const story = run && STORIES[run.id];
  const target = run?.solved ? PLAZA : story?.zone;
  const targetLabel = run?.solved ? "해든 광장" : story?.place;
  return (
    <section className="space-y-3">
      {storageError && (
        <p role="alert">
          브라우저 저장 공간을 사용할 수 없어 이번 방문 동안만 기록돼요.
        </p>
      )}
      {hint && (
        <p role="status" className="rounded-lg bg-amber-50 p-3">
          {hint}
        </p>
      )}
      {run && story ? (
        <article className="space-y-3 rounded-xl border border-[#d9c3a3] bg-[#fffdf8] p-4">
          <h3 className="text-base font-bold">{story.title}</h3>
          <p>{story.request}</p>
          {zone === null ? (
            <p>실내에서 나와 마을 의뢰를 이어 주세요.</p>
          ) : zone !== target && target ? (
            <button
              className={button}
              disabled={moving}
              onClick={() => travel(target)}
            >
              {targetLabel}으로 이동
            </button>
          ) : run.solved ? (
            <>
              <p>광장에 돌아왔다. 누구에게 건네줄까?</p>
              {story.endings.map((e, i) => (
                <button
                  key={e.keepsake}
                  className={button}
                  disabled={!day || moving}
                  onClick={() => {
                    save(finish(journal, zone, i === 0 ? 0 : 1, day));
                    setHint(e.scene);
                  }}
                >
                  {e.recipient}
                </button>
              ))}
            </>
          ) : (
            <>
              <p className="rounded-lg bg-[#f6efdf] p-3">{story.clue}</p>
              {run.id === "bath" && (
                <p aria-live="polite">
                  물 온도 {temperature(run.moves)}° · 남은 국자{" "}
                  {3 - run.moves.length}개
                </p>
              )}
              {run.id === "stars" && (
                <p aria-live="polite">
                  별길 ·{" "}
                  {run.moves.length
                    ? run.moves.map((n) => story.tools[n]).join(" → ")
                    : "첫 별을 골라 주세요"}
                </p>
              )}
              <div className="flex flex-wrap gap-2">
                {story.tools.map((tool, i) => (
                  <button
                    className={button}
                    key={tool}
                    disabled={moving}
                    onClick={() => {
                      const result = tryMove(run, zone, i);
                      save({ ...journal, run: result.run });
                      setHint(
                        result.run.solved
                          ? "해결했어! 광장에 돌아가 소식을 전하자."
                          : result.hint,
                      );
                    }}
                  >
                    {tool}
                  </button>
                ))}
              </div>
            </>
          )}
        </article>
      ) : (
        <>
          <p>
            마을 사람의 부탁을 골라 보세요. 기념품은 이 브라우저의 캐릭터 수첩에
            남고, 다음 날 답장이 도착해요.
          </p>
          {storyIds.map((id) => (
            <article
              key={id}
              className="space-y-2 rounded-xl border border-[#d9c3a3] bg-[#fffdf8] p-3"
            >
              <h3 className="text-sm font-bold">{STORIES[id].title}</h3>
              <p>{STORIES[id].request}</p>
              <button
                className={button}
                aria-label={STORIES[id].title + " 시작"}
                onClick={() => {
                  save({ ...journal, run: { id, moves: [], solved: false } });
                  setHint("");
                }}
              >
                부탁 맡기
              </button>
            </article>
          ))}
        </>
      )}
      {journal.memories.length > 0 && (
        <section className="space-y-2">
          <h3 className="font-bold">
            기념품 수첩 ({journal.memories.length}/6)
          </h3>
          {journal.memories.map((m) => {
            const e = STORIES[m.id].endings[m.ending];
            return (
              <details
                key={e.keepsake}
                className="rounded-lg border border-[#d9c3a3] p-3"
              >
                <summary className="cursor-pointer font-semibold">
                  {e.keepsake} · {day > m.day ? "답장 도착" : "내일 답장"}
                </summary>
                <p className="mt-2">{e.scene}</p>
                {day > m.day && <p className="mt-2">{e.reply}</p>}
              </details>
            );
          })}
        </section>
      )}
    </section>
  );
}
