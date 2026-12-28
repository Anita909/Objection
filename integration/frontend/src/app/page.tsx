"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { ApiError, endDebate, sendReply, startDebate, waitForAnswer, type Message } from "./api";
import type { Mood } from "./cat";
import { Answer, Bye, Thinking } from "./dialogue";
import { Cat, Room } from "./pixels";

const GREETINGS: Record<string, string> = {
  day: "오늘은 뭘 말려줄까?",
  dusk: "저녁엔 뭘 말려줄까?",
  night: "이 밤에 뭘 말려줄까?",
};
const PETTING: { mood: Mood; speech: string }[] = [
  { mood: "happy", speech: "골골… 기분 좋다냥." },
  { mood: "doubt", speech: "잠깐! 근거는 있냥?" },
  { mood: "objection", speech: "네 편이지만 반대야!" },
];
const EXAMPLES = [
  ["퇴사할까?", "전 애인한테 연락할래"],
  ["밤샐래", "새 폰 사도 될까?"],
  ["운동 쉴까?", "과제 내일 할래"],
];

// 서버가 지금 하는 일(events의 step)에 맞춘 자세. 여기 없는 일은 생각하는 자세로 둔다.
const WORKING: Record<string, Mood> = {
  start: "listening",
  analyze: "listening",
  scout: "doubt",
  research: "doubt",
  requery: "doubt",
};

const BYE_MS = 10_000;

/** 첫 답을 받은 뒤의 토론 */
type Debate = { id: string; mine: string; answer: Message; replies: number };

// data-time은 layout.tsx의 스크립트가 바꾼다.
function watchTime(onChange: () => void) {
  const observer = new MutationObserver(onChange);
  observer.observe(document.documentElement, { attributeFilter: ["data-time"] });
  return () => observer.disconnect();
}

export default function HomePage() {
  const time = useSyncExternalStore(watchTime, () => document.documentElement.dataset.time!, () => "night");
  const [reaction, setReaction] = useState<Mood | null>(null);
  const [speech, setSpeech] = useState<string | null>(null);
  const [pets, setPets] = useState(0);
  const [topic, setTopic] = useState(0);
  const [claim, setClaim] = useState("");
  const [debate, setDebate] = useState<Debate | null>(null);
  const [reply, setReply] = useState<string | null>(null);
  // 답을 기다리는 동안 보여줄 내 말과 반대냥이 하는 일
  const [work, setWork] = useState<{ mine: string; mood: Mood; speech: string } | null>(null);
  const [bye, setBye] = useState<string | null>(null);
  // 재주장을 보내지 못한 이유
  const [notice, setNotice] = useState<string | null>(null);
  const request = useRef<AbortController | null>(null);
  const input = useRef<HTMLTextAreaElement>(null);

  const busy = work !== null;
  const mood =
    work?.mood ??
    reaction ??
    (bye ? "happy" : reply !== null ? "listening" : debate ? "objection" : claim ? "listening" : time === "night" ? "drowsy" : "idle");

  // 반응은 4초 뒤 풀리고, 할 일이 없으면 40초 뒤 잠든다.
  useEffect(() => {
    if (busy || reaction === "asleep" || (!reaction && (claim || debate))) return;
    const timer = reaction
      ? setTimeout(() => setReaction(null), 4000)
      : setTimeout(() => react("asleep", "쿨… 쿨…"), 40000);
    return () => clearTimeout(timer);
  }, [busy, reaction, speech, claim, debate]);

  // 토론에서 뒤로 가면 앱을 나가지 않고, 적은 글이 남은 입력 화면으로 돌아온다.
  const debateId = debate?.id;
  useEffect(() => {
    if (!debateId) return;
    const close = () => {
      request.current?.abort();
      endDebate(debateId);
      setDebate(null);
      setReply(null);
      setWork(null);
      setBye(null);
      setNotice(null);
      setSpeech(null);
      setReaction(null);
    };
    addEventListener("popstate", close);
    return () => removeEventListener("popstate", close);
  }, [debateId]);

  // 인사를 다 보여준 뒤 첫 화면으로 돌아간다.
  useEffect(() => {
    if (!bye) return;
    const timer = setTimeout(() => history.back(), BYE_MS);
    return () => clearTimeout(timer);
  }, [bye]);

  function react(mood: Mood, speech: string) {
    setReaction(mood);
    setSpeech(speech);
  }

  function wake() {
    if (reaction !== "asleep") return;
    setReaction(null);
    setSpeech(null);
  }

  function pet(cat: HTMLElement) {
    if (busy) return;
    if (reaction === "asleep") return react("drowsy", "으냥… 깼다냥.");
    const next = PETTING[pets % PETTING.length];
    setPets(pets + 1);
    react(next.mood, next.speech);
    if (!matchMedia("(prefers-reduced-motion: reduce)").matches)
      cat.animate([{ translate: "0 0" }, { translate: "0 -12px" }, { translate: "0 0" }], 240);
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!claim.trim()) {
      input.current?.focus();
      return react("sulky", "할 말부터 적어보라냥!");
    }
    const mine = claim.trim();
    const answered = await ask(mine, (signal) => startDebate(mine, signal));
    if (!answered) return;
    setDebate({ ...answered, mine, replies: 0 });
    history.pushState(null, "");
  }

  async function argueBack() {
    const mine = reply?.trim();
    if (!debate || !mine) return;
    const answered = await ask(mine, async (signal) => {
      await sendReply(debate.id, mine, signal);
      return debate.id;
    });
    if (!answered) return;
    setDebate({ ...answered, mine, replies: debate.replies + 1 });
    setReply(null);
  }

  /** 말을 보내고 답을 기다린다. 실패하면 이유를 말하고 null을 준다. 적은 글은 남아 있어 다시 보낼 수 있다. */
  async function ask(mine: string, send: (signal: AbortSignal) => Promise<string>) {
    const { signal } = (request.current = new AbortController());
    setReaction(null);
    setSpeech(null);
    setNotice(null);
    setWork({ mine, mood: "listening", speech: "음, 잘 듣고 있다냥." });
    try {
      const id = await send(signal);
      const answer = await waitForAnswer(
        id,
        ({ step, message }) => setWork({ mine, mood: WORKING[step] ?? "thinking", speech: message }),
        signal,
      );
      return { id, answer };
    } catch (e) {
      if (signal.aborted) return null;
      const reason = e instanceof ApiError ? e.message : "앗, 문제가 생겼다냥. 다시 한번 해 달라냥.";
      react("sorry", reason);
      setNotice(reason);
      return null;
    } finally {
      if (!signal.aborted) setWork(null);
    }
  }

  function stop() {
    if (!debate) return;
    const count = debate.replies ? ` 재주장 ${debate.replies}번을 주고받았다냥.` : "";
    setClaim("");
    setReaction(null);
    setBye(`오늘 토론 즐거웠다냥!${count}\n언제든 다시 이야기하자냥 😊`);
  }

  return (
    <main className="mx-auto flex h-dvh min-h-[480px] max-w-[450px] flex-col bg-wall font-pixel">
      <h1 className="px-5 pt-[calc(20px+env(safe-area-inset-top))] text-2xl text-title">Objection!</h1>

      <div className="relative min-h-0 flex-1 overflow-hidden">
        <Room />
        <button
          type="button"
          aria-label="반대냥 쓰다듬기"
          onClick={(e) => pet(e.currentTarget)}
          className="absolute bottom-[calc(31*var(--dot))] left-[calc(50%-34*var(--dot))] h-[calc(52*var(--dot))] w-[calc(72*var(--dot))] cursor-pointer focus-visible:outline-2 focus-visible:outline-ink"
        >
          <Cat mood={mood} />
        </button>
      </div>

      {work ? (
        <Thinking mine={work.mine} speech={work.speech} />
      ) : bye ? (
        <Bye speech={bye} />
      ) : debate ? (
        <Answer
          mine={debate.mine}
          answer={debate.answer}
          notice={notice}
          reply={reply}
          onReplyChange={setReply}
          onSend={argueBack}
          onStop={stop}
        />
      ) : (
        <form
          onSubmit={submit}
          className="border-t-2 border-slate bg-ink px-5 pt-4 pb-[calc(16px+env(safe-area-inset-bottom))]"
        >
          <p aria-live="polite" className="text-[22px] break-keep">
            {speech ?? GREETINGS[time]}
          </p>

          <textarea
            ref={input}
            value={claim}
            onFocus={wake}
            onChange={(e) => {
              wake();
              setClaim(e.target.value);
            }}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
                e.preventDefault();
                e.currentTarget.form?.requestSubmit();
              }
            }}
            aria-label="내 주장"
            placeholder="네 생각을 말해봐"
            maxLength={2000}
            rows={2}
            className="mt-3 block field-sizing-content max-h-28 min-h-16 w-full resize-none border-2 border-mist bg-transparent px-3 py-2 font-body text-[17px] leading-6 placeholder:text-mist focus:border-cream focus:outline-none"
          />

          <div className="mt-2 text-base text-mist">
            {EXAMPLES[topic].map((text) => (
              <Choice
                key={text}
                onClick={() => {
                  setClaim(text);
                  input.current?.focus();
                  react("doubt", "그거 진심이냥?");
                }}
              >
                {text}
              </Choice>
            ))}
            <Choice onClick={() => setTopic((topic + 1) % EXAMPLES.length)}>다른 주제 보기</Choice>
          </div>

          <button className="mt-3 h-12 w-full cursor-pointer bg-cream text-lg text-ink hover:bg-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cream active:translate-y-0.5">
            말해보기
          </button>
        </form>
      )}
    </main>
  );
}

function Choice({ onClick, children }: { onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="group block min-h-9 w-full cursor-pointer text-left hover:text-cream focus-visible:text-cream focus-visible:outline-none"
    >
      <span aria-hidden="true" className="mr-2 opacity-0 group-hover:opacity-100 group-focus-visible:opacity-100">
        &gt;
      </span>
      {children}
    </button>
  );
}
