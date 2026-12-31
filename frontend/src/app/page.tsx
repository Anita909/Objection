"use client";

import { useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from "react";
import { ApiError, endDebate, ping, sendReply, startDebate, waitForAnswer } from "./api";
import type { Mood } from "./cat";
import { Chat, Composer, type Turn } from "./dialogue";
import { loadPast, Past, savePast, type Debate } from "./past";
import { Pet } from "./pet";
import { Room } from "./pixels";
import { Settings } from "./settings";

const GREETINGS: Record<string, string> = {
  day: "오늘은 뭘 말려줄까?",
  dusk: "저녁엔 뭘 말려줄까?",
  night: "이 밤에 뭘 말려줄까?",
};
// 고양이를 건드릴 때마다 차례로 보여준다.
const PETTING: { mood: Mood; speech: string }[] = [
  { mood: "drowsy", speech: "으냥… 졸리다냥." },
  { mood: "happy", speech: "골골… 기분 좋다냥." },
  { mood: "doubt", speech: "잠깐! 근거는 있냥?" },
  { mood: "objection", speech: "네 편이지만 반대야!" },
  { mood: "idle", speech: "뒹굴뒹굴… 심심하다냥." },
];
// 들었다 내려놓을 때마다 차례로 보여준다. mood가 null이면 걸어서 가 버린다.
const DROPPED: { mood: Mood | null; speech: string }[] = [
  { mood: null, speech: "내 발로 갈 거다냥." },
  { mood: "angry", speech: "하악! 함부로 들지 말라냥!" },
  { mood: "sulky", speech: "흥, 삐졌다냥." },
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
  const [drops, setDrops] = useState(0);
  const [touches, setTouches] = useState(0);
  const [topic, setTopic] = useState(0);
  const [claim, setClaim] = useState("");
  // 토론을 시작하면 주고받은 말이 쌓인다. 첫 화면에서는 null
  const [turns, setTurns] = useState<Turn[] | null>(null);
  // 지난 토론 목록과 그중 읽고 있는 것. 목록을 열지 않았으면 null
  const [past, setPast] = useState<Debate[] | null>(null);
  const [reading, setReading] = useState<Debate | null>(null);
  const [settings, setSettings] = useState(false);
  const [draft, setDraft] = useState("");
  // 답을 기다리는 동안 보여줄 내 말과 반대냥이 하는 일
  const [work, setWork] = useState<{ mine: string; mood: Mood; speech: string } | null>(null);
  const [bye, setBye] = useState<string | null>(null);
  // 보내지 못한 이유
  const [notice, setNotice] = useState<string | null>(null);
  const request = useRef<AbortController | null>(null);
  const debateId = useRef<string | null>(null);
  const input = useRef<HTMLTextAreaElement>(null);
  const room = useRef<HTMLDivElement>(null);
  // 화면이 바뀌기 직전의 방 크기
  const roomWas = useRef<Keyframe | null>(null);

  const busy = work !== null;
  const mood =
    work?.mood ??
    reaction ??
    (bye ? "happy" : draft ? "listening" : turns?.length ? (turns.at(-1)?.answer.mood ?? "objection") : claim && !past && !settings ? "listening" : null);

  // 배포한 서버는 15분 쉬면 잠들어 토론을 잊는다. 화면을 열 때 미리 깨우고, 보고 있는 동안 잠들지 않게 한다.
  useEffect(() => {
    ping();
    const timer = setInterval(() => {
      if (!document.hidden) ping();
    }, 5 * 60_000);
    return () => clearInterval(timer);
  }, []);

  // 반응은 4초 뒤 풀리고, 할 일이 없으면 마음대로 돌아다닌다.
  useEffect(() => {
    if (busy || (!reaction && !speech)) return;
    const timer = setTimeout(() => {
      setReaction(null);
      setSpeech(null);
    }, 4000);
    return () => clearTimeout(timer);
  }, [busy, reaction, speech, touches]);

  // 토론, 기록, 설정에서 뒤로 가면 앱을 나가지 않고, 적은 글이 남은 홈으로 돌아온다.
  const away = turns !== null || past !== null || settings;

  // 방이 줄어든 만큼 채팅창이 올라오고, 홈으로 돌아오면 거꾸로 내려간다.
  useLayoutEffect(() => {
    if (!roomWas.current || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    room.current!.animate([roomWas.current, roomSize(room.current!)], {
      duration: 700,
      easing: "cubic-bezier(0.45, 0, 0.15, 1)",
    });
  }, [away]);

  useEffect(() => {
    if (!away) return;
    const close = () => {
      if (reading) return setReading(null);
      request.current?.abort();
      if (debateId.current) endDebate(debateId.current);
      debateId.current = null;
      roomWas.current = roomSize(room.current!);
      setTurns(null);
      setPast(null);
      setSettings(false);
      setDraft("");
      setWork(null);
      setBye(null);
      setNotice(null);
      setSpeech(null);
      setReaction(null);
    };
    addEventListener("popstate", close);
    return () => removeEventListener("popstate", close);
  }, [away, reading]);

  function react(mood: Mood | null, speech: string) {
    setReaction(mood);
    setSpeech(speech);
  }

  function pet(cat: HTMLElement) {
    if (busy) return;
    const next = PETTING[pets % PETTING.length];
    setPets(pets + 1);
    react(next.mood, next.speech);
    if (!matchMedia("(prefers-reduced-motion: reduce)").matches)
      cat.animate([{ translate: "0 0" }, { translate: "0 -12px" }, { translate: "0 0" }], { duration: 240, composite: "add" });
  }

  /** 만지는 동안에는 반응이 풀리는 시간을 다시 센다. */
  function touch(mood: Mood, speech: string) {
    if (busy) return;
    setTouches(touches + 1);
    react(mood, speech);
  }

  function drop(intoBox: boolean) {
    if (busy) return;
    if (intoBox) return react(null, "여긴 마음에 든다냥.");
    const next = DROPPED[drops % DROPPED.length];
    setDrops(drops + 1);
    react(next.mood, next.speech);
  }

  function submit() {
    if (!claim.trim()) return react("sulky", "할 말부터 적어보라냥!");
    leaveHome();
    ask(claim.trim(), []);
  }

  function leaveHome() {
    roomWas.current = roomSize(room.current!);
    history.pushState(null, "");
    setReaction(null);
    setSpeech(null);
  }

  function openPast() {
    leaveHome();
    setPast(loadPast());
  }

  function openSettings() {
    leaveHome();
    setSettings(true);
  }

  function read(debate: Debate) {
    history.pushState(null, "");
    setReading(debate);
  }

  function argueBack() {
    if (busy || !turns) return;
    if (draft.trim()) ask(draft.trim(), turns);
    else react("sulky", "");
  }

  /** 말을 보내고 답을 기다린다. 실패하면 이유를 말하고, 적은 글을 입력칸에 돌려놓아 다시 보낼 수 있다. */
  async function ask(mine: string, before: Turn[]) {
    const { signal } = (request.current = new AbortController());
    setTurns(before);
    setDraft("");
    setReaction(null);
    setSpeech(null);
    setNotice(null);
    setWork({ mine, mood: "listening", speech: "음, 잘 듣고 있다냥." });
    try {
      if (debateId.current) await sendReply(debateId.current, mine, signal);
      else debateId.current = await startDebate(mine, () => setWork({ mine, mood: "thinking", speech: "자다가 일어나는 중이다냥. 1분쯤 걸린다냥." }), signal);
      const answer = await waitForAnswer(
        debateId.current,
        ({ step, message }) => setWork({ mine, mood: WORKING[step] ?? "thinking", speech: message }),
        signal,
      );
      const all = [...before, { mine, answer }];
      setTurns(all);
      savePast(debateId.current, all);
    } catch (e) {
      if (signal.aborted) return;
      // 첫 답을 못 받은 토론은 서버가 이어 가지 못하므로 새로 시작하게 한다.
      if (!before.length) debateId.current = null;
      setReaction("sorry");
      setNotice(e instanceof ApiError ? e.message : "앗, 문제가 생겼다냥. 다시 한번 해 달라냥.");
      setDraft(mine);
    } finally {
      if (!signal.aborted) setWork(null);
    }
  }

  function stop() {
    // 아직 받은 답이 없으면 인사할 것도 없다.
    if (!turns?.length) return history.back();
    request.current?.abort();
    setWork(null);
    setNotice(null);
    setReaction(null);
    setDraft("");
    setClaim("");
    const replies = turns.length - 1;
    setBye(`오늘 토론 즐거웠다냥!${replies ? ` 재주장 ${replies}번을 주고받았다냥.` : ""} 언제든 다시 이야기하자냥.`);
  }

  return (
    <main className="mx-auto flex h-dvh min-h-[480px] max-w-[450px] flex-col bg-wall">
      <header className="flex justify-between px-5 pt-[calc(20px+env(safe-area-inset-top))] text-title">
        <h1 className="text-2xl">Objection!</h1>
        <div className="-my-1.5 -mr-3 flex">
          {turns ? (
            !bye && <HeaderButton onClick={stop}>그만하기</HeaderButton>
          ) : away ? (
            <HeaderButton onClick={() => history.back()}>{reading ? "목록" : "닫기"}</HeaderButton>
          ) : (
            <>
              <HeaderButton onClick={openPast}>기록</HeaderButton>
              <HeaderButton onClick={openSettings}>설정</HeaderButton>
            </>
          )}
        </div>
      </header>

      {/* 홈을 떠나면 고양이만 보이는 높이로 고정해, 답이 길어져도 방이 움직이지 않는다. */}
      <div
        ref={room}
        className={`relative overflow-hidden ${away ? "h-[calc(72*var(--dot))] shrink-0 [--dot:2px]" : "min-h-0 shrink basis-0 grow-[9999]"}`}
      >
        <Room />
        <Pet mood={mood} grudge={busy ? null : DROPPED[drops % DROPPED.length].mood} onPet={pet} onStroke={() => touch("petted", "골골골… 거기 좋다냥.")} onPat={() => touch("patted", "궁디팡팡! 더 해 달라냥.")} onLift={() => react(null, "으악, 내려놓으라냥!")} onDrop={drop} />
      </div>

      {turns ? (
        <Chat
          turns={turns}
          work={work}
          bye={bye}
          notice={notice}
          draft={draft}
          onDraftChange={setDraft}
          onSend={argueBack}
          onRestart={() => history.back()}
        />
      ) : past ? (
        <Past debates={past} reading={reading} onRead={read} />
      ) : settings ? (
        <Settings />
      ) : (
        // 방이 커지는 동안 아래가 비지 않게 grow를 두되, 평소에는 방이 남는 자리를 다 가진다.
        <section
          aria-label="반대냥에게 말하기"
          className="flex shrink-0 grow flex-col justify-end border-t-2 border-slate bg-ink px-4 pt-4 pb-[calc(16px+env(safe-area-inset-bottom))]"
        >
          <p aria-live="polite" className="px-1 text-2xl break-keep">
            {speech ?? GREETINGS[time]}
          </p>

          <div className="my-3 px-1 text-lg text-fog">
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

          <Composer label="내 주장" value={claim} onChange={setClaim} onSend={submit} input={input} />
        </section>
      )}
    </main>
  );
}

const roomSize = (el: HTMLElement): Keyframe => ({
  flex: `0 0 ${el.offsetHeight}px`,
  "--dot": getComputedStyle(el).getPropertyValue("--dot"),
});

function HeaderButton({ onClick, children }: { onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="h-11 cursor-pointer px-3 text-lg underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-title"
    >
      {children}
    </button>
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
