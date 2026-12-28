import { useEffect, useRef, useState } from "react";
import type { Detail, Message, Source } from "./api";

const focus = (el: HTMLElement | null) => el?.focus();

const PRIMARY =
  "h-12 flex-1 cursor-pointer bg-cream text-lg text-ink hover:bg-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cream active:translate-y-0.5";
const SECONDARY =
  "h-12 flex-1 cursor-pointer border-2 border-mist text-lg text-cream hover:border-cream focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cream active:translate-y-0.5";

/** 토론하는 동안의 아래 칸. 입력창 높이에서 시작해, 긴 답은 화면 절반까지만 늘어나고 그 안에서 넘겨 본다. */
function Panel({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <section
      aria-label={label}
      className="border-t-2 border-slate bg-ink px-5 pt-4 pb-[calc(16px+env(safe-area-inset-bottom))]"
    >
      <div className="flex max-h-[max(285px,50dvh)] min-h-[285px] flex-col">{children}</div>
    </section>
  );
}

function Mine({ text }: { text: string }) {
  return <p className="shrink-0 truncate font-body text-[15px] text-mist">“{text}”</p>;
}

/** 답을 기다리는 동안 반대냥이 지금 하는 일을 말한다. */
export function Thinking({ mine, speech }: { mine: string; speech: string }) {
  return (
    <Panel label="반대냥이 생각하는 중">
      <Mine text={mine} />
      <p aria-live="polite" className="mt-3 min-h-0 flex-1 overflow-y-auto text-[22px] leading-8 break-keep wrap-anywhere">
        {speech}
      </p>
    </Panel>
  );
}

export function Bye({ speech }: { speech: string }) {
  return (
    <Panel label="인사">
      <p aria-live="polite" className="text-[22px] leading-8 break-keep whitespace-pre-line">
        {speech}
      </p>
    </Panel>
  );
}

/** 짧은 답과 더보기, 재주장·그만하기 버튼. 재주장을 누르면 답을 보면서 적을 수 있다. */
export function Answer({
  mine,
  answer,
  notice,
  reply,
  onReplyChange,
  onSend,
  onStop,
}: {
  mine: string;
  answer: Message;
  notice: string | null;
  /** 적고 있는 재주장. 아직 재주장을 누르지 않았으면 null */
  reply: string | null;
  onReplyChange: (reply: string) => void;
  onSend: () => void;
  onStop: () => void;
}) {
  const [open, setOpen] = useState(false);
  const details = useRef<HTMLDivElement>(null);

  // 펼친 내용이 바로 보이게 올려준다.
  useEffect(() => {
    if (open) details.current?.scrollIntoView({ block: "start" });
  }, [open]);

  return (
    <Panel label="반대냥의 답">
      <Mine text={mine} />

      <div className="mt-3 min-h-0 flex-1 overflow-y-auto wrap-anywhere">
        <p
          ref={focus}
          tabIndex={-1}
          className="font-body text-[17px] leading-[26px] break-keep whitespace-pre-line focus:outline-none"
        >
          {answer.text}
        </p>
        <div id="details" ref={details} hidden={!open} className="pt-3">
          {answer.details.map((detail, i) => (
            <DetailBlock key={i} detail={detail} />
          ))}
        </div>
      </div>

      {reply === null && answer.details.length > 0 && (
        <button
          type="button"
          aria-expanded={open}
          aria-controls="details"
          onClick={() => setOpen(!open)}
          className="mt-1 min-h-11 shrink-0 cursor-pointer self-start text-base text-mist underline underline-offset-4 hover:text-cream focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-cream"
        >
          {open ? "접기" : "더보기"}
        </button>
      )}

      {notice && (
        <p role="alert" className="mt-2 shrink-0 text-base break-keep">
          {notice}
        </p>
      )}

      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (reply === null) onReplyChange("");
          else onSend();
        }}
        className="mt-2 shrink-0"
      >
        {reply !== null && (
          <textarea
            ref={focus}
            value={reply}
            onChange={(e) => onReplyChange(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
                e.preventDefault();
                e.currentTarget.form?.requestSubmit();
              }
            }}
            aria-label="재주장"
            placeholder="뭐가 다르다고 생각하냥?"
            maxLength={2000}
            rows={2}
            className="mb-3 block h-16 w-full resize-none border-2 border-mist bg-transparent px-3 py-2 font-body text-[17px] leading-6 placeholder:text-mist focus:border-cream focus:outline-none"
          />
        )}
        <div className="flex gap-3">
          <button className={PRIMARY}>{reply === null ? "재주장" : "보내기"}</button>
          <button type="button" onClick={onStop} className={SECONDARY}>
            그만하기
          </button>
        </div>
      </form>
    </Panel>
  );
}

function DetailBlock({ detail }: { detail: Detail }) {
  // 출처는 AI가 찾아온 주소라 웹 주소만 링크로 만든다.
  const sources = detail.sources.filter(({ url }) => /^https?:\/\//i.test(url));
  return (
    <section className="mb-4 border-t border-slate pt-3 font-body">
      <h2 className="text-[17px] leading-6 break-keep">{detail.title}</h2>
      <p className="mt-1 text-[15px] leading-6 break-keep whitespace-pre-line text-mist">{detail.text}</p>
      {sources.length > 0 && (
        <ul className="mt-1">
          {sources.map((source) => (
            <li key={source.url}>
              <a
                href={source.url}
                target="_blank"
                rel="noopener noreferrer"
                className="block py-1.5 text-[15px] leading-6 underline underline-offset-4 hover:text-white"
              >
                {sourceName(source)}
              </a>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

const sourceName = ({ publisher, title, url }: Source) => [publisher, title].filter(Boolean).join(" · ") || url;
