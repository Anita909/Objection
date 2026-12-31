// 토론 서버(backend)와 주고받는 곳. 응답 모양은 backend/schemas.py와 같다.
export type Source = { title: string; publisher: string; url: string; check: string };
export type Detail = { counter_id: string | null; title: string; text: string; sources: Source[] };
export type AnswerMood = "objection" | "sulky" | "poof";
export type Message = { role: "user" | "frog"; text: string; details: Detail[]; mood?: AnswerMood | null };
export type DebateEvent = { step: string; message: string };
type Debate = {
  id: string;
  status: "working" | "ready" | "error";
  events: DebateEvent[];
  messages: Message[];
  error: { error: string; message: string } | null;
};

const API_URL = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:8000";

/** message는 화면에 그대로 보여줄 수 있는 문장이다. */
export class ApiError extends Error {
  constructor(
    message: string,
    readonly offline = false,
  ) {
    super(message);
  }
}

async function request(method: string, path: string, body?: object, signal?: AbortSignal) {
  let res: Response;
  try {
    res = await fetch(API_URL + path, {
      method,
      headers: body && { "Content-Type": "application/json" },
      body: body && JSON.stringify(body),
      signal,
    });
  } catch (e) {
    if (signal?.aborted) throw e;
    throw new ApiError("서버와 연결이 안 된다냥. 서버가 켜져 있는지 확인해 달라냥.", true);
  }
  if (res.status === 204) return null;
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new ApiError(data.message || "앗, 문제가 생겼다냥. 다시 한번 해 달라냥.");
  return data;
}

const LOCAL = /\/\/(localhost|127\.0\.0\.1)(:|\/|$)/.test(API_URL);
const WAKE_LIMIT = 120_000;

/** 서버가 대답하는지 물어본다. 무료 호스팅은 오래 쉬면 서버가 잠들고, 이 요청이 깨우기 시작한다. */
export async function ping(signal?: AbortSignal): Promise<boolean> {
  const timeout = AbortSignal.timeout(10_000);
  try {
    return (await fetch(`${API_URL}/health`, { signal: signal ? AbortSignal.any([signal, timeout]) : timeout })).ok;
  } catch {
    return false;
  }
}

/** 배포한 서버가 잠들어 있으면 깰 때까지(약 1분) 기다린다. 내 컴퓨터의 서버는 스스로 켜지지 않으므로 기다리지 않는다. */
async function wakeServer(onWaking: () => void, signal: AbortSignal) {
  if (LOCAL) return;
  // 깨어 있으면 바로 대답하므로, 늦어질 때만 알린다.
  const notice = setTimeout(() => signal.aborted || onWaking(), 3000);
  try {
    const giveUp = Date.now() + WAKE_LIMIT;
    while (!(await ping(signal)) && Date.now() < giveUp) {
      signal.throwIfAborted();
      await sleep(2000);
    }
    signal.throwIfAborted();
  } finally {
    clearTimeout(notice);
  }
}

export async function startDebate(claim: string, onWaking: () => void, signal: AbortSignal): Promise<string> {
  await wakeServer(onWaking, signal);
  const debate: Debate = await request("POST", "/debates", { claim }, signal);
  return debate.id;
}

export async function sendReply(id: string, message: string, signal: AbortSignal) {
  await request("POST", `/debates/${id}/replies`, { message }, signal);
}

/** 실패해도 서버가 오래된 토론부터 스스로 잊으므로 기다리지 않는다. */
export function endDebate(id: string) {
  request("DELETE", `/debates/${id}`).catch(() => {});
}

const sleep = (ms: number) => new Promise((done) => setTimeout(done, ms));

/** 답이 나올 때까지 1초마다 물어보고, 그동안 온 진행 문구를 하나씩 넘겨준다. */
export async function waitForAnswer(id: string, onEvent: (event: DebateEvent) => void, signal: AbortSignal): Promise<Message> {
  let shown = 0;
  let failures = 0;
  while (true) {
    let debate: Debate | null = null;
    try {
      debate = await request("GET", `/debates/${id}`, undefined, signal);
      failures = 0;
    } catch (e) {
      // 잠깐 끊긴 것은 다시 물어보고, 서버가 거절한 것(사라진 토론 등)은 바로 알린다.
      if (!(e instanceof ApiError && e.offline) || ++failures >= 5) throw e;
    }
    if (debate?.status === "error") throw new ApiError(debate.error!.message);
    if (debate?.status === "ready") return debate.messages.at(-1)!;
    const event = debate?.events[shown];
    if (event) {
      shown += 1;
      onEvent(event);
    }
    // 문구가 한꺼번에 와도 읽을 시간을 준다.
    await sleep(event ? 1600 : 1000);
    signal.throwIfAborted();
  }
}
