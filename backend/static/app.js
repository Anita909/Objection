// 이의있음 시연 화면: 서버에 주장을 보내고, 1초마다 진행 상황을 물어봐서 개구리의 표정과 말을 바꿔요.
const $ = (id) => document.getElementById(id);
const HELLO = "안녕하세요! 어떤 주장이든 말해 보세요.\n제가 반박해볼게요.";
const BYE_SECONDS = 10; // 그만하기를 누른 뒤 인사말을 보여 주는 시간

// 에이전트가 지금 하는 일 → 개구리 GIF (static/frog/ 안의 파일 이름)
const FACE = {
  start: "listen", analyze: "listen",
  scout: "search", research: "search", requery: "search",
  counter: "think", check: "think", report: "think", debate: "think", wait: "think", done: "think",
};
const FACES = ["idle", "listen", "search", "think", "shout", "talk"];
FACES.forEach((name) => { new Image().src = `frog/${name}.gif`; }); // 미리 받아 둬서 깜빡이지 않게 해요

let debateId = null;
let replies = 0;
let mode = "claim"; // claim: 첫 주장 입력 / busy: 답 기다림 / choose: 버튼 2개 / reply: 재주장 입력 / bye: 인사

const sleep = (ms) => new Promise((done) => setTimeout(done, ms));

function face(name) {
  const src = `frog/${name}.gif`;
  if ($("frog").getAttribute("src") !== src) $("frog").src = src;
}

function say(text) {
  $("speech").textContent = text;
  $("announce").textContent = text;
  $("sources").hidden = true;
  $("bubble").scrollTop = 0;
}

function setMode(next) {
  mode = next;
  const typing = mode === "claim" || mode === "reply";
  $("form").hidden = mode === "busy" || mode === "bye";
  $("input").hidden = !typing;
  $("stop").hidden = mode === "claim";
  $("left").textContent = { claim: "주장하기", reply: "보내기" }[mode] || "재주장";
  $("label").textContent = mode === "claim" ? "내 주장" : "재주장";
  $("input").placeholder = mode === "claim" ? "예: 폴더블 폰은 살 이유가 없다" : "어떤 점이 다르다고 생각하세요?";
  if (typing) $("input").focus();
}

function home() {
  debateId = null;
  replies = 0;
  $("mine").hidden = true;
  $("input").value = "";
  face("idle");
  say(HELLO);
  setMode("claim");
}

async function api(method, path, body) {
  let res;
  try {
    res = await fetch(path, {
      method,
      headers: { "Content-Type": "application/json" },
      body: body && JSON.stringify(body),
    });
  } catch {
    throw new Error("서버와 연결이 안 돼요. 서버가 켜져 있는지 확인해 주세요.");
  }
  if (res.status === 204) return null;
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.message || "앗, 문제가 생겼어요. 다시 한번 해 주세요.");
  return data;
}

// 답이 나올 때까지 물어보면서 진행 문구를 하나씩 보여 줘요
async function waitForAnswer() {
  let shown = 0;
  let failures = 0;
  while (true) {
    let debate;
    try {
      debate = await api("GET", `/debates/${debateId}`);
      failures = 0;
    } catch (e) {
      if (++failures >= 5) throw e;
      await sleep(1000);
      continue;
    }
    if (debate.status !== "working") return debate;
    if (shown < debate.events.length) {
      const event = debate.events[shown++];
      face(FACE[event.step] || "think");
      say(event.message);
      await sleep(1600); // 문구가 한꺼번에 와도 읽을 수 있게 하나씩 보여 줘요
    } else {
      await sleep(1000);
    }
  }
}

// 개구리가 말하듯 한 글자씩 보여 줘요. 말풍선을 누르면 바로 다 보여요
async function speak(text) {
  $("announce").textContent = text;
  $("sources").hidden = true;
  let skip = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const onClick = () => { skip = true; };
  $("bubble").addEventListener("click", onClick);
  face("talk");
  const letters = [...text];
  for (let i = 1; i <= letters.length && !skip; i += 1) {
    $("speech").textContent = letters.slice(0, i).join("");
    $("bubble").scrollTop = $("bubble").scrollHeight;
    await sleep(28);
  }
  $("speech").textContent = text;
  $("bubble").removeEventListener("click", onClick);
  $("bubble").scrollTop = 0;
  face("idle");
}

function showSources(sources) {
  const links = sources.filter((s) => /^https?:\/\//i.test(s.url));
  $("sources").hidden = links.length === 0;
  $("sources").open = false;
  $("sources").querySelector("ul").replaceChildren(...links.map((s) => {
    const a = document.createElement("a");
    a.href = s.url;
    a.target = "_blank";
    a.rel = "noopener noreferrer";
    a.textContent = [s.publisher, s.title].filter(Boolean).join(" · ") || s.url;
    const li = document.createElement("li");
    li.append(a);
    return li;
  }));
}

async function send(text) {
  const first = mode === "claim";
  setMode("busy");
  $("mine").textContent = text;
  $("mine").hidden = false;
  face("listen");
  say("음, 잘 듣고 있어요.");
  try {
    if (first) {
      debateId = (await api("POST", "/debates", { claim: text })).id;
    } else {
      await api("POST", `/debates/${debateId}/replies`, { message: text });
    }
    const debate = await waitForAnswer();
    if (debate.status === "error") throw new Error(debate.error.message);
    if (!first) replies += 1;
    $("input").value = "";
    const answer = debate.messages.at(-1);
    face("shout");
    say("이의 있어요!");
    await sleep(1500);
    await speak(answer.text);
    showSources(answer.sources);
    setMode("choose");
  } catch (e) { // 실패하면 쓴 글을 남겨 두고 다시 보낼 수 있게 해요
    face("idle");
    say(e.message);
    setMode(first ? "claim" : "reply");
    $("input").value = text;
  }
}

async function bye() {
  setMode("bye");
  $("mine").hidden = true;
  api("DELETE", `/debates/${debateId}`).catch(() => {});
  face("talk");
  say(`오늘 토론 즐거웠어요!${replies ? ` 재주장 ${replies}번을 주고받았어요.` : ""}\n언제든 다시 이야기해요 😊`);
  await sleep(BYE_SECONDS * 1000);
  home();
}

$("form").addEventListener("submit", (e) => {
  e.preventDefault();
  if (mode === "choose") {
    face("listen");
    setMode("reply");
    return;
  }
  const text = $("input").value.trim();
  if (text && (mode === "claim" || mode === "reply")) send(text);
});
$("stop").addEventListener("click", bye);
$("input").addEventListener("keydown", (e) => {
  // 한글을 조합하는 중의 Enter는 보내기가 아니에요
  if (e.key === "Enter" && !e.shiftKey && !e.isComposing) {
    e.preventDefault();
    $("form").requestSubmit();
  }
});

home();
