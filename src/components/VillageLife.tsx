"use client";

import { useEffect, useState } from "react";
import {
  activities,
  activityNames,
  choose,
  feedback,
  lastVisit,
  promptFor,
  readDiary,
  resultFor,
} from "@/world/systems/villageLife";
import type { Activity, Diary } from "@/world/systems/villageLife";
import { soundEngine } from "@/world/systems/soundEngine";

const button =
  "rounded-lg border border-[#bdac91] bg-white px-3 py-2 font-semibold text-[#503822] disabled:opacity-50";
const memoryFallback = new Map<string, Diary>();
function read(key: string): Diary {
  if (memoryFallback.has(key)) return memoryFallback.get(key)!;
  try {
    return readDiary(localStorage.getItem(key));
  } catch {
    return {};
  }
}
function useDiary(homeId: string) {
  const key = "vica_village_life_v1:" + homeId;
  const [diary, setDiary] = useState(() => read(key));
  const [temporary, setTemporary] = useState(false);
  useEffect(() => {
    const sync = (e: StorageEvent) => {
      if (e.key === key || e.key === null) {
        memoryFallback.delete(key);
        setDiary(read(key));
      }
    };
    window.addEventListener("storage", sync);
    return () => window.removeEventListener("storage", sync);
  }, [key]);
  function pick(id: Activity, day: string, expected: number[], index: number) {
    const before = read(key);
    const next = choose(before, id, day, expected, index);
    if (next !== before) {
      try {
        localStorage.setItem(key, JSON.stringify(next));
        memoryFallback.delete(key);
        setTemporary(false);
      } catch {
        memoryFallback.set(key, next);
        setTemporary(true);
      }
    }
    setDiary(next);
    if (next !== before && id === "radio" && expected.length === 2)
      soundEngine.playRadioTune(index);
  }
  return { diary, pick, temporary };
}

export function lifeRoom(
  room: string | null | undefined,
): Activity | undefined {
  switch (room) {
    case "interior_burger_shop":
      return "diner";
    case "interior_bakery":
      return "radio";
    case "interior_my_home":
      return "dream";
  }
}
const locations = { diner: "버거집", radio: "베이커리", dream: "마이홈" };
export function LifeEcho({
  homeId,
  day,
  id,
}: {
  homeId: string;
  day: string;
  id: Activity;
}) {
  const { diary } = useDiary(homeId);
  const prior = lastVisit(diary, id, day);
  if (!prior) return null;
  return (
    <aside className="pointer-events-auto rounded-xl bg-[#fff5df] p-2 text-xs text-[#503822]">
      <p>{resultFor(id, prior.picks).echo}</p>
      {id === "radio" && (
        <button
          className={button}
          onClick={() => soundEngine.playRadioTune(prior.picks[2])}
        >
          신청곡 듣기
        </button>
      )}
    </aside>
  );
}

export function VillageLife({
  homeId,
  day,
  pet,
}: {
  homeId: string;
  day: string;
  pet: string;
}) {
  const { diary, pick, temporary } = useDiary(homeId);
  const [selected, setSelected] = useState<Activity>("diner");
  const [hint, setHint] = useState("");
  const picks = diary[selected]?.find((v) => v.day === day)?.picks ?? [];
  const done = picks.length === 3;
  const stage = promptFor(selected, picks);
  const previous = lastVisit(diary, selected, day);
  return (
    <section className="space-y-3">
      <div className="flex flex-wrap gap-2">
        {activities.map((id) => (
          <button
            className={
              button + (id === selected ? " ring-2 ring-[#52846c]" : "")
            }
            key={id}
            aria-pressed={id === selected}
            onClick={() => {
              setSelected(id);
              setHint("");
            }}
          >
            {activityNames[id]}
          </button>
        ))}
      </div>
      <article className="space-y-3 rounded-xl border border-[#d9c3a3] bg-[#fffaf0] p-4">
        <header className="flex items-center justify-between gap-2">
          <h3 className="text-base font-bold">{activityNames[selected]}</h3>
          <span className="text-xs text-[#755841]">
            {["1 / 3", "2 / 3", "3 / 3", "오늘 완료"][picks.length]}
          </span>
        </header>
        {previous && (
          <p className="rounded-lg bg-[#f3ead5] p-2">
            {resultFor(selected, previous.picks).echo}
          </p>
        )}
        {selected === "dream" && <p>{pet}의 베개 옆에 산책 수첩을 펼쳤다.</p>}
        {!!picks.length && !done && (
          <ol aria-label="지금까지의 선택" className="flex flex-wrap gap-1">
            {picks.map((n, i) => (
              <li key={i} className="rounded-md bg-[#ebe1ca] px-2 py-1">
                {promptFor(selected, picks.slice(0, i)).options[n]}
              </li>
            ))}
          </ol>
        )}
        {done ? (
          <>
            <h4 className="font-bold">{resultFor(selected, picks).title}</h4>
            <p>{resultFor(selected, picks).scene}</p>
            <p>내일 {locations[selected]}에서 뒷이야기를 만나요.</p>
          </>
        ) : (
          <>
            <p>{stage.line}</p>
            <div className="flex flex-wrap gap-2">
              {stage.options.map((label, i) => (
                <button
                  className={button}
                  key={selected + picks.length + label}
                  disabled={!day}
                  onClick={() => {
                    const message = feedback(selected, picks, i);
                    setHint(message ?? "");
                    if (!message) pick(selected, day, picks, i);
                  }}
                >
                  {label}
                </button>
              ))}
            </div>
            {hint && <p role="status">{hint}</p>}
          </>
        )}
      </article>
      {temporary && (
        <p role="status">
          브라우저 저장 공간을 사용할 수 없어 이번 방문 동안만 기록돼요.
        </p>
      )}
    </section>
  );
}
