import { useRef } from "react";

export type Counterargument = { title: string; description: string };

const focus = (el: HTMLElement | null) => el?.focus();

/** 반론을 대사처럼 하나씩 넘겨 본다. 높이를 입력창과 맞춰 방이 움직이지 않게 한다. */
export function Dialogue({
  claim,
  lines,
  step,
  onStep,
  onRestart,
}: {
  claim: string;
  lines: Counterargument[];
  step: number;
  onStep: (step: number) => void;
  onRestart: () => void;
}) {
  const last = step === lines.length - 1;
  const steppedAt = useRef(-Infinity);

  function next(e: React.MouseEvent) {
    // "다음 반론"을 연달아 누르다 같은 자리의 "다른 말 해보기"까지 눌러 결과를 잃지 않게 한다.
    if (last) return e.timeStamp - steppedAt.current > 600 && onRestart();
    steppedAt.current = e.timeStamp;
    onStep(step + 1);
  }

  return (
    <section
      aria-label="반대냥의 반론"
      className="border-t-2 border-slate bg-ink px-5 pt-4 pb-[calc(16px+env(safe-area-inset-bottom))]"
    >
      <div className="flex h-[285px] flex-col">
        <div className="flex gap-4 font-body text-[15px] text-mist">
          <p className="min-w-0 flex-1 truncate">“{claim}”</p>
          <p aria-label={`반론 ${lines.length}개 중 ${step + 1}번째`}>
            {step + 1} / {lines.length}
          </p>
        </div>

        <div key={step} id="line" aria-live="polite" className="mt-3 min-h-0 flex-1 overflow-y-auto wrap-anywhere">
          <h2 className="text-[22px] leading-8 break-keep">{lines[step].title}</h2>
          <p className="mt-2 font-body text-[17px] leading-7 break-keep whitespace-pre-line">{lines[step].description}</p>
        </div>

        <div className="mt-3 flex gap-3">
          {step > 0 && (
            <button
              type="button"
              onClick={() => onStep(step - 1)}
              className="h-12 w-24 cursor-pointer border-2 border-mist text-lg text-cream hover:border-cream focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cream active:translate-y-0.5"
            >
              이전
            </button>
          )}
          <button
            ref={focus}
            type="button"
            aria-describedby="line"
            onClick={next}
            className="h-12 flex-1 cursor-pointer bg-cream text-lg text-ink hover:bg-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cream active:translate-y-0.5"
          >
            {last ? "다른 말 해보기" : "다음 반론"}
          </button>
        </div>
      </div>
    </section>
  );
}
