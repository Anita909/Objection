"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { flushSync } from "react-dom";
import type { Mood } from "./cat";
import { Dialogue, type Counterargument } from "./dialogue";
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

// 반론을 넘길 때마다 번갈아 짓는 자세
const ARGUING: Mood[] = ["objection", "doubt"];

const API_URL = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:8000";

/** 연결에 실패하면 null, 성공하면 반론 목록(비어 있을 수 있다) */
async function analyze(claim: string): Promise<Counterargument[] | null> {
  try {
    const res = await fetch(`${API_URL}/analyze`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ claim }),
      signal: AbortSignal.timeout(120_000),
    });
    if (!res.ok) return null;
    const { counterarguments } = await res.json();
    return Array.isArray(counterarguments) ? counterarguments : null;
  } catch {
    return null;
  }
}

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
  const [lines, setLines] = useState<Counterargument[] | null>(null);
  const [step, setStep] = useState(0);
  const input = useRef<HTMLTextAreaElement>(null);

  const mood = reaction ?? (lines ? ARGUING[step % ARGUING.length] : claim ? "listening" : time === "night" ? "drowsy" : "idle");

  const busy = reaction === "thinking";

  // 반응은 4초 뒤 풀리고, 할 일이 없으면 40초 뒤 잠든다.
  useEffect(() => {
    if (busy || reaction === "asleep" || (!reaction && claim)) return;
    const timer = reaction
      ? setTimeout(() => setReaction(null), 4000)
      : setTimeout(() => react("asleep", "쿨… 쿨…"), 40000);
    return () => clearTimeout(timer);
  }, [busy, reaction, speech, claim]);

  // 결과에서 뒤로 가면 앱을 나가지 않고, 적은 글이 남은 입력 화면으로 돌아온다.
  useEffect(() => {
    if (!lines) return;
    const close = () => {
      setLines(null);
      setSpeech(null);
      setReaction(null);
    };
    addEventListener("popstate", close);
    return () => removeEventListener("popstate", close);
  }, [lines]);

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
    react("thinking", "음… 따져보는 중이다냥.");
    // 응답이 너무 빠르면 로딩이 번쩍이기만 하므로 최소 1.2초는 보여준다.
    const [found] = await Promise.all([analyze(claim.trim()), new Promise((resolve) => setTimeout(resolve, 1200))]);
    if (!found) return react("sorry", "연결이 안 된다냥. 다시 눌러줘!");
    if (!found.length) return react("sorry", "반박할 말을 못 찾았다냥…");
    setReaction(null);
    setStep(0);
    setLines(found);
    history.pushState(null, "");
  }

  function restart() {
    flushSync(() => {
      setLines(null);
      setClaim("");
      setSpeech(null);
      setReaction(null);
    });
    input.current?.focus();
    history.back();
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

      {lines ? (
        <Dialogue
          claim={claim.trim()}
          lines={lines}
          step={step}
          onStep={(next) => {
            setReaction(null);
            setStep(next);
          }}
          onRestart={restart}
        />
      ) : (
        <form
          onSubmit={submit}
          className="border-t-2 border-slate bg-ink px-5 pt-4 pb-[calc(16px+env(safe-area-inset-bottom))]"
        >
          <fieldset disabled={busy} className="contents">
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

            <button className="mt-3 h-12 w-full cursor-pointer bg-cream text-lg text-ink hover:bg-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cream active:translate-y-0.5 disabled:cursor-default disabled:bg-mist">
              {busy ? "분석 중" : "말해보기"}
            </button>
          </fieldset>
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
