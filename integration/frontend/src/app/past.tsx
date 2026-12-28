import { useState } from "react";
import { Turns, type Turn } from "./dialogue";

/** 이 브라우저에만 남는 지난 토론. at은 마지막으로 답을 받은 시각(ms) */
export type Debate = { id: string; at: number; turns: Turn[] };

// Turn의 모양이 바뀌면 번호를 올린다. 옛 기록을 잘못 읽어 화면이 깨지는 것을 막는다.
const KEY = "objection:past:1";
// shortcut: 50개까지만 둔다, 더 오래 남겨야 하면 IndexedDB나 서버로 옮긴다.
const LIMIT = 50;

export function loadPast(): Debate[] {
  try {
    const saved = JSON.parse(localStorage.getItem(KEY) ?? "[]");
    return Array.isArray(saved) ? saved : [];
  } catch {
    return [];
  }
}

export function savePast(id: string, turns: Turn[]) {
  const others = loadPast().filter((debate) => debate.id !== id);
  try {
    localStorage.setItem(KEY, JSON.stringify([{ id, at: Date.now(), turns }, ...others].slice(0, LIMIT)));
  } catch {
    // 저장이 막힌 브라우저에서도 토론은 이어 간다.
  }
}

const clearPast = () => localStorage.removeItem(KEY);

const focus = (el: HTMLElement | null) => el?.focus();

/** 지난 토론 목록. 하나를 고르면 그때 주고받은 말을 보여준다. */
export function Past({
  debates,
  reading,
  onRead,
  onClear,
}: {
  debates: Debate[];
  reading: Debate | null;
  onRead: (debate: Debate) => void;
  onClear: () => void;
}) {
  const [sure, setSure] = useState(false);

  return (
    <section
      key={reading?.id}
      ref={focus}
      tabIndex={-1}
      aria-label={reading ? "지난 토론 내용" : "지난 토론"}
      className="min-h-0 flex-1 overflow-y-auto overscroll-contain border-t-2 border-slate bg-ink px-4 pb-[calc(16px+env(safe-area-inset-bottom))] text-lg leading-[26px] break-keep wrap-anywhere focus:outline-none"
    >
      {reading ? (
        <>
          <p className="px-1 pt-4 text-xs text-fog">{summary(reading)}</p>
          <Turns turns={reading.turns} />
        </>
      ) : (
        <>
          <h2 className="px-1 pt-4 pb-1 text-2xl">지난 토론</h2>
          {debates.length === 0 && <p className="px-1 pt-2 text-fog">아직 나눈 토론이 없어요.</p>}
          <ul>
            {debates.map((debate) => (
              <li key={debate.id} className="border-b-2 border-slate/50">
                <button
                  type="button"
                  onClick={() => onRead(debate)}
                  className="w-full cursor-pointer px-1 py-3 text-left hover:bg-slate/30 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-cream"
                >
                  <span className="line-clamp-2">{debate.turns[0].mine}</span>
                  <span className="mt-1 block text-xs text-fog">{summary(debate)}</span>
                </button>
              </li>
            ))}
          </ul>
          {debates.length > 0 && (
            <button
              type="button"
              onBlur={() => setSure(false)}
              onClick={() => {
                if (!sure) return setSure(true);
                clearPast();
                onClear();
              }}
              className="mt-2 ml-auto block h-11 cursor-pointer px-1 text-xs text-fog underline underline-offset-4 hover:text-cream focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-cream"
            >
              {sure ? "한 번 더 누르면 모두 지워져요" : "모두 지우기"}
            </button>
          )}
        </>
      )}
    </section>
  );
}

const summary = ({ at, turns }: Debate) => `${dayName(new Date(at))} · ${turns.length}번 주고받음`;

function dayName(date: Date) {
  const today = new Date();
  const yesterday = new Date(today.getFullYear(), today.getMonth(), today.getDate() - 1);
  if (date.toDateString() === today.toDateString()) return "오늘";
  if (date.toDateString() === yesterday.toDateString()) return "어제";
  const year = date.getFullYear() === today.getFullYear() ? undefined : "numeric";
  return date.toLocaleDateString("ko-KR", { year, month: "long", day: "numeric" });
}
