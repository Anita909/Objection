import { useState } from "react";
import { clearPast, loadPast } from "./past";

// layout.tsx의 스크립트가 같은 이름으로 읽는다.
const KEY = "objection:time";
const TIMES = [
  ["auto", "지금 시각에 맞추기"],
  ["day", "낮"],
  ["dusk", "노을"],
  ["night", "밤"],
];

function loadTime() {
  try {
    return localStorage.getItem(KEY) ?? "auto";
  } catch {
    return "auto";
  }
}

const focus = (el: HTMLElement | null) => el?.focus();

export function Settings() {
  const [time, setTime] = useState(loadTime);
  const [count, setCount] = useState(() => loadPast().length);
  const [sure, setSure] = useState(false);

  function choose(value: string) {
    try {
      localStorage.setItem(KEY, value);
    } catch {
      return; // 저장이 막힌 브라우저에서는 고르지 못한다.
    }
    setTime(value);
    // 바꾼 탭에는 storage 이벤트가 오지 않아 직접 알린다.
    dispatchEvent(new Event("storage"));
  }

  return (
    <section
      ref={focus}
      tabIndex={-1}
      aria-label="설정"
      className="min-h-0 flex-1 overflow-y-auto overscroll-contain border-t-2 border-slate bg-ink px-5 pb-[calc(16px+env(safe-area-inset-bottom))] text-lg break-keep focus:outline-none"
    >
      <h2 className="pt-4 pb-2 text-2xl">설정</h2>
      <fieldset>
        <legend className="text-xs text-fog">방의 시간</legend>
        {TIMES.map(([value, name]) => (
          <label key={value} className="flex h-11 cursor-pointer items-center gap-3 text-fog hover:text-cream has-checked:text-cream">
            <input
              type="radio"
              name="time"
              value={value}
              checked={time === value}
              onChange={() => choose(value)}
              className="size-4 cursor-pointer appearance-none border-2 border-mist checked:border-cream checked:bg-[#e9b44c] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cream"
            />
            {name}
          </label>
        ))}
      </fieldset>
      <div className="mt-3 border-t-2 border-slate/50 pt-2">
        {count > 0 ? (
          <button
            type="button"
            onBlur={() => setSure(false)}
            onClick={() => {
              if (!sure) return setSure(true);
              clearPast();
              setCount(0);
            }}
            className="h-11 cursor-pointer text-left underline decoration-slate underline-offset-4 hover:decoration-cream focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-cream"
          >
            {sure ? "한 번 더 누르면 모두 지워져요" : `지난 토론 ${count}개 모두 지우기`}
          </button>
        ) : (
          <p className="py-2 text-fog">지울 토론이 없어요</p>
        )}
        <p className="text-xs text-fog">지난 토론은 이 기기에만 저장돼요</p>
      </div>
    </section>
  );
}
