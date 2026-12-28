import { useEffect, useId, useRef, useState } from "react";
import type { Detail, Message, Source } from "./api";

/** 내 말과 그에 대한 반대냥의 답 */
export type Turn = { mine: string; answer: Message };

const focus = (el: HTMLElement | null) => el?.focus();

/** 토론하는 동안의 아래 칸. 주고받은 말이 위에서부터 쌓이고, 입력칸은 늘 맨 아래에 있다. */
export function Chat({
  turns,
  work,
  bye,
  notice,
  draft,
  onDraftChange,
  onSend,
  onRestart,
}: {
  turns: Turn[];
  work: { mine: string; speech: string } | null;
  bye: string | null;
  notice: string | null;
  draft: string;
  onDraftChange: (draft: string) => void;
  onSend: () => void;
  onRestart: () => void;
}) {
  const log = useRef<HTMLDivElement>(null);
  const waiting = work !== null;

  // 새 말이 오면 방금 주고받은 말의 처음부터 읽게 한다.
  useEffect(() => {
    log.current?.lastElementChild?.scrollIntoView({ block: "start" });
  }, [turns.length, waiting, bye]);

  // 보낸 뒤에는 화면 키보드를 내려 답이 가려지지 않게 한다.
  useEffect(() => {
    if (waiting) log.current?.focus();
  }, [waiting]);

  return (
    <section aria-label="반대냥과의 토론" className="flex min-h-0 flex-1 flex-col border-t-2 border-slate bg-ink">
      <div
        ref={log}
        role="log"
        aria-label="주고받은 말"
        tabIndex={0}
        className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 pb-4 text-lg leading-[26px] break-keep wrap-anywhere focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-cream"
      >
        <Turns turns={turns} />
        {work && (
          <div className="pt-4">
            <Mine text={work.mine} />
            <p className="mt-4 px-1">{work.speech}</p>
          </div>
        )}
        {bye && (
          <div className="pt-4">
            <div className="tail-up">
              <div className="bubble bg-cream text-ink">{bye}</div>
            </div>
          </div>
        )}
      </div>

      <div className="shrink-0 px-4 pt-3 pb-[calc(16px+env(safe-area-inset-bottom))]">
        {notice && (
          <p role="alert" className="pb-2 text-lg leading-[26px] break-keep">
            {notice}
          </p>
        )}
        {bye ? (
          <button
            ref={focus}
            type="button"
            onClick={onRestart}
            className="h-12 w-full cursor-pointer bg-cream text-2xl text-ink hover:bg-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cream active:translate-y-0.5"
          >
            다른 말 해보기
          </button>
        ) : (
          <Composer label="재주장" value={draft} onChange={onDraftChange} onSend={onSend} waiting={waiting} />
        )}
      </div>
    </section>
  );
}

/** 주고받은 말풍선들 */
export function Turns({ turns }: { turns: Turn[] }) {
  return turns.map(({ mine, answer }, i) => (
    <div key={i} className="pt-4">
      <Mine text={mine} />
      <Answer answer={answer} />
    </div>
  ));
}

/** 홈과 토론에서 같은 자리에 있는 입력칸. 빈 칸에서 보내면 커서만 옮기고 onSend가 말해 준다. */
export function Composer({
  label,
  value,
  onChange,
  onSend,
  waiting = false,
  input,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  onSend: () => void;
  waiting?: boolean;
  input?: React.RefObject<HTMLTextAreaElement | null>;
}) {
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        if (!value.trim()) e.currentTarget.querySelector("textarea")?.focus();
        onSend();
      }}
      className="flex items-end border-2 border-mist focus-within:border-cream"
    >
      <textarea
        ref={input}
        value={value}
        readOnly={waiting}
        onChange={(e) => onChange(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
            e.preventDefault();
            e.currentTarget.form?.requestSubmit();
          }
        }}
        aria-label={label}
        placeholder={waiting ? "답을 기다리는 중" : " "}
        maxLength={2000}
        rows={1}
        className="caret field-sizing-content max-h-28 min-h-12 min-w-0 flex-1 resize-none bg-transparent px-3 py-3 text-lg leading-6 placeholder:text-fog focus:outline-none"
      />
      {/* 보이는 버튼은 작아도 누르는 자리는 48px로 둔다. */}
      <button
        disabled={waiting}
        aria-label="보내기"
        className="group grid size-12 shrink-0 cursor-pointer place-items-center focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-cream disabled:cursor-default"
      >
        <span className="grid size-8 place-items-center bg-cream text-ink group-hover:bg-white group-active:translate-y-0.5 group-disabled:bg-mist">
          <svg viewBox="0 0 11 10" width="16.5" height="15" fill="currentColor" shapeRendering="crispEdges" aria-hidden="true">
            <path d="M9 0h2v7H4v1h2v2H4V8H2V7H0V5h2V4h2V2h2v2H4v1h5z" />
          </svg>
        </span>
      </button>
    </form>
  );
}

function Mine({ text }: { text: string }) {
  return <p className="bubble ml-auto bg-slate whitespace-pre-line text-white">{text}</p>;
}

/** 답을 문단마다 말풍선 하나로 나누고, 자세한 설명은 그 말을 한 말풍선에 붙인다. */
function Answer({ answer }: { answer: Message }) {
  const paragraphs = answer.text.split("\n\n");
  // "근거 하나, …" 문단은 반론 설명과 순서가 같고, 나머지 설명은 첫 말풍선의 것이다.
  const evidence = answer.details.filter((detail) => detail.counter_id);
  const rest = answer.details.filter((detail) => !detail.counter_id);
  const bubbles = paragraphs.map((text) => ({ text, details: text.startsWith("근거 ") ? evidence.splice(0, 1) : [] }));
  bubbles[0].details.push(...rest);
  bubbles.at(-1)!.details.push(...evidence);

  return (
    <div className="tail-up mt-5 space-y-2">
      {bubbles.map((bubble, i) => (
        <Bubble key={i} {...bubble} />
      ))}
    </div>
  );
}

function Bubble({ text, details }: { text: string; details: Detail[] }) {
  // 한 번도 누르지 않았으면 null
  const [open, setOpen] = useState<boolean | null>(null);
  const id = useId();
  const box = useRef<HTMLDivElement>(null);

  // 펼치거나 접은 말풍선이 화면 밖으로 밀리면 보일 만큼만 옮긴다.
  useEffect(() => {
    if (open !== null) box.current?.scrollIntoView({ block: "nearest" });
  }, [open]);

  return (
    <div ref={box} className="bubble bg-cream text-ink">
      <p id={`${id}-text`} className="whitespace-pre-line">
        {text}
      </p>
      {details.length > 0 && (
        <>
          <div id={`${id}-details`} hidden={!open} className="pb-3">
            {details.map((detail, i) => (
              <DetailBlock key={i} detail={detail} />
            ))}
          </div>
          {/* 글자는 작아도 누르는 자리는 44px로 둔다. */}
          <button
            type="button"
            aria-expanded={!!open}
            aria-controls={`${id}-details`}
            aria-describedby={`${id}-text`}
            onClick={() => setOpen(!open)}
            className="-mt-5 -mr-[15px] -mb-[11px] ml-auto flex h-11 min-w-11 cursor-pointer items-end justify-end pr-[15px] pb-2 pl-3 text-xs underline decoration-slate underline-offset-4 hover:decoration-ink focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ink"
          >
            {open ? "접기" : "근거보기"}
          </button>
        </>
      )}
    </div>
  );
}

function DetailBlock({ detail }: { detail: Detail }) {
  // 출처는 AI가 찾아온 주소라 웹 주소만 링크로 만든다.
  const sources = detail.sources.filter(({ url }) => /^https?:\/\//i.test(url));
  return (
    <div className="pt-2">
      <h2>{detail.title}</h2>
      <p className="mt-1 whitespace-pre-line">{detail.text}</p>
      {sources.length > 0 && (
        <ul className="mt-1">
          {sources.map((source) => (
            <li key={source.url}>
              <a
                href={source.url}
                target="_blank"
                rel="noopener noreferrer"
                className="block py-2 underline decoration-slate underline-offset-4 hover:decoration-ink focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ink"
              >
                {sourceName(source)}
              </a>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

const sourceName = ({ publisher, title, url }: Source) => [publisher, title].filter(Boolean).join(" · ") || url;
