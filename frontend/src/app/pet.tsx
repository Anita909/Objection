import { useEffect, useRef, useState, type MouseEvent, type PointerEvent } from "react";
import { heart, SPEED, type Mood } from "./cat";
import { Cat, INSIDE, Rects } from "./pixels";
import { oval } from "./rects";

// 위치는 도트 단위다. x는 방 그림에서 고양이 그림의 왼쪽 끝, y는 바닥에서 뜬 높이.
type Point = { x: number; y: number };
const BOX: Point = { x: 72, y: 3 };
const HOME = 20;
// 들렸을 때 손에 잡히는 등 꼭대기 (그림 좌표)
const GRIP: Point = { x: 42, y: 9 };
// 부르면 서둘러 온다.
const HURRY = 2.5;
// 커서가 멈춘 뒤에도 이만큼(ms)은 더 바라본다.
const WATCH = 2500;
// 문지르기: 이만큼(도트) 넘게 가야 한 번이고, 이만큼(ms) 쉬면 처음부터 다시 센다.
const SWEEP = 5;
const PAUSE = 700;
const RESTS: Mood[] = ["idle", "drowsy", "asleep", "happy"];

const shadow = oval(36, 2, 32, 1.8, "var(--floor)");

const move = ({ x, y }: Point) => `calc(${x} * var(--dot)) calc(${-y} * var(--dot))`;
const START = { translate: move(BOX) };

const between = (a: number, b: number) => a + Math.random() * (b - a);
const boxed = ({ x, y }: Point) => x === BOX.x && y === BOX.y;
const overBox = ({ x, y }: Point) => y > BOX.y && Math.abs(x - BOX.x) < 20;

async function tick(signal: AbortSignal) {
  const now = await new Promise<number>(requestAnimationFrame);
  signal.throwIfAborted();
  return now;
}

async function wait(ms: number, signal: AbortSignal) {
  await new Promise((done) => setTimeout(done, ms));
  signal.throwIfAborted();
}

function measure(cat: HTMLElement) {
  const room = cat.parentElement!.getBoundingClientRect();
  const dot = cat.offsetWidth / 72;
  const half = room.width / dot / 2;
  return { room, dot, left: 80 - half, right: 80 + half };
}

/**
 * 방 안을 돌아다니는 고양이. mood가 있으면 그 자세로 멈추고, null이면 마음대로 지낸다.
 * 끌면 들리고, 놓으면 떨어져 착지한 뒤 grudge(null이면 걸어가기)로 반응한다.
 * 좌우로 문지르면 onStroke, 엉덩이를 누르면 onPat, 다른 곳을 누르면 onPet을 부른다.
 * onDrop은 그 반응이 시작될 때 부르고, 상자 위에 놓았는지를 알린다.
 */
export function Pet({ mood, grudge, onPet, onStroke, onPat, onLift, onDrop }: {
  mood: Mood | null;
  grudge: Mood | null;
  onPet: (cat: HTMLElement) => void;
  onStroke: () => void;
  onPat: () => void;
  onLift: () => void;
  onDrop: (intoBox: boolean) => void;
}) {
  const [pose, setPose] = useState<Mood>("boxed");
  const [face, setFace] = useState<1 | -1>(1);
  const [frame, setFrame] = useState(1);
  const [pace, setPace] = useState(1);
  const [held, setHeld] = useState(false);
  const cat = useRef<HTMLButtonElement>(null);
  const ground = useRef<SVGSVGElement>(null);
  const at = useRef<Point>(BOX);
  const hand = useRef<Point>(BOX);
  const press = useRef<Point | null>(null);
  const dragged = useRef(false);
  // 방금 손에서 놓였고 아직 반응하지 않았다.
  const released = useRef(false);
  // 지금 보이는 자세
  const shape = useRef<Mood>("boxed");
  // 문지르는 손: 마지막으로 꺾은 곳과 방향, 오간 횟수, 마지막으로 움직인 때
  const rub = useRef({ x: 0, way: 0, sweeps: 0, time: -Infinity });
  const slap = useRef<ReturnType<typeof setTimeout>>(undefined);
  // 떠오르는 하트들. 자리는 고양이 그림에 대한 비율(%)이다.
  const [hearts, setHearts] = useState<{ id: number; x: number; y: number }[]>([]);
  // 상자 속 고양이에게 손이 마지막으로 다가온 때
  const near = useRef(-Infinity);
  // 방 안에서 커서가 마지막으로 움직인 때
  const seen = useRef(-Infinity);

  useEffect(() => {
    let last = "";
    const notice = (e: globalThis.PointerEvent) => {
      // 고양이가 커서 밑을 지나가기만 해도 브라우저가 같은 자리의 pointermove를 보낸다.
      const spot = `${e.clientX},${e.clientY}`;
      if (spot !== last && cat.current!.parentElement!.contains(e.target as Node)) seen.current = performance.now();
      last = spot;
    };
    addEventListener("pointermove", notice);
    addEventListener("pointerdown", notice);
    return () => {
      removeEventListener("pointermove", notice);
      removeEventListener("pointerdown", notice);
    };
  }, []);

  function show(next: Mood) {
    shape.current = next;
    setPose(next);
  }

  useEffect(() => {
    const life = new AbortController();
    const { signal } = life;
    const still = matchMedia("(prefers-reduced-motion: reduce)").matches;

    const put = (p: Point) => {
      at.current = p;
      cat.current!.style.translate = move(p);
      ground.current!.style.translate = move({ x: p.x, y: 0 });
      ground.current!.style.scale = `${Math.max(0.3, 1 - p.y / 100)} 1`;
      ground.current!.style.opacity = boxed(p) ? "0" : "1";
    };
    /** 고양이가 다 보이는 x의 범위 */
    const view = () => {
      const { left, right } = measure(cat.current!);
      return { left: left - 4, right: right - 68 };
    };

    const watching = () => performance.now() - seen.current < WATCH;

    /** 앉아서 쉰다. 커서가 움직이는 동안은 계속 앉아서 바라본다. */
    async function sit(ms: number) {
      show("sitting");
      await wait(ms, signal);
      while (watching()) await wait(200, signal);
    }

    /** curious면 걷다가도 커서가 움직이면 멈춰 앉아 바라본 뒤 마저 간다. */
    async function walk(to: number, { pace = 1, curious = false } = {}) {
      const way = to < at.current.x ? -1 : 1;
      setFace(way === -1 ? 1 : -1);
      setPace(pace);
      show("walking");
      let last = await tick(signal);
      while (at.current.x !== to) {
        const { left, right } = view();
        if (curious && watching() && at.current.x >= left && at.current.x <= right) {
          await sit(0);
          show("walking");
          last = await tick(signal);
        }
        const now = await tick(signal);
        const step = (Math.min(now - last, 50) / 1000) * SPEED * pace;
        last = now;
        put({ x: Math.abs(to - at.current.x) <= step ? to : at.current.x + way * step, y: 0 });
      }
    }

    async function hop(to: Point) {
      const from = at.current;
      setFace(to.x < from.x ? 1 : -1);
      show("standing");
      const start = await tick(signal);
      for (let t = 0; t < 1; ) {
        t = Math.min(1, ((await tick(signal)) - start) / 450);
        put({ x: from.x + (to.x - from.x) * t, y: from.y + (to.y - from.y) * t + 64 * t * (1 - t) });
      }
      put(to);
    }

    async function fall(intoBox: boolean) {
      const from = at.current;
      const to = intoBox ? BOX : { x: from.x, y: 0 };
      const height = from.y - to.y;
      const ms = Math.sqrt(height / 200) * 1000;
      const start = await tick(signal);
      for (let t = 0; t < 1; ) {
        t = Math.min(1, ((await tick(signal)) - start) / ms);
        put({ x: from.x + (to.x - from.x) * t, y: from.y - height * t * t });
        // 낮은 데서 놓으면 자세를 바꿀 틈이 없다.
        if (!intoBox && ms > 200 && t * ms > 90) show("falling");
      }
      put(to);
    }

    async function land() {
      show("crouch");
      await wait(170, signal);
    }

    /** 착지하고 나서 반응하기 전에 한 박자 쉰다. */
    async function breathe() {
      show("rising");
      if (grudge === "angry") return wait(350, signal);
      await wait(160, signal);
      show(grudge ? "sitting" : "standing");
      await wait(grudge ? 750 : 400, signal);
    }

    async function dangle() {
      show("held");
      for (;;) {
        const now = await tick(signal);
        const { x, y } = at.current;
        const lag = hand.current.x - x;
        const ease = still ? 1 : 0.3;
        put({ x: x + lag * ease, y: y + (hand.current.y - y) * ease });
        // 끌려가는 반대쪽으로 다리가 쏠리고, 가만히 들고 있으면 버둥거린다.
        const kick = Math.abs(lag) > 3 ? -Math.sign(lag) * face : Math.sin(now / 160);
        if (!still) setFrame(kick > 0.5 ? 2 : kick < -0.5 ? 0 : 1);
      }
    }

    /** 상자에서 쉰다. 가끔 숨어서 밖을 엿보고, 손이 다가오면 숨어서 경계한다. */
    async function stayIn() {
      show("boxed");
      const until = performance.now() + between(6000, 11000);
      const peek = performance.now() + between(2000, 4000);
      for (;;) {
        await wait(100, signal);
        const now = performance.now();
        const hiding = shape.current === "wary";
        const hide = now - near.current < WATCH || (now > peek && now < peek + 2500);
        if (hide !== hiding) {
          show("ducked");
          await wait(hide ? 350 : 200, signal);
          show(hide ? "wary" : "boxed");
        }
        if (now > until && !hide) return;
      }
    }

    /** 할 일이 없을 때: 상자에서 쉬다가 나와서 걷고, 뒹굴고, 화면 밖에도 다녀온다. */
    async function roam(dropped: boolean) {
      if (!dropped && !boxed(at.current)) {
        await sit(800);
      }
      for (let leave = dropped; ; leave = false) {
        if (boxed(at.current)) {
          await stayIn();
          await hop({ x: HOME, y: 0 });
        }
        const next = Math.random();
        if (leave || next < 0.25) {
          const { left, right } = view();
          const ends = [left - 76, right + 76];
          const way = Math.random() < 0.5 ? 0 : 1;
          // 들렸다 놓여 토라진 길에는 커서를 봐도 멈추지 않는다.
          await walk(ends[way], { curious: !leave });
          await wait(between(1000, 6000), signal);
          // 나간 쪽으로 다시 들어올 때가 더 많다.
          put({ x: ends[Math.random() < 0.65 ? way : 1 - way], y: 0 });
        } else if (next < 0.45) {
          await walk(HOME + 10, { curious: true });
          await hop(BOX);
          continue;
        }
        const { left, right } = view();
        // 여기저기 들르며 멈춰 섰다가, 느긋하게 또는 종종거리며 다시 간다.
        for (let stops = Math.ceil(between(0, 3)); stops > 0; stops--) {
          await walk(between(left, right), { pace: between(0.8, 1.5), curious: true });
          show("standing");
          await wait(between(300, 1500), signal);
        }
        await sit(between(800, 2000));
        const rest = RESTS[Math.floor(Math.random() * RESTS.length)];
        if (rest === "happy") await flop();
        else show(rest);
        await wait(between(4000, 8000), signal);
        if (rest === "happy") await getUp();
      }
    }

    /** 배를 깔았다가 옆으로 누워 발라당 뒤집힌다. */
    async function flop() {
      if (shape.current === "happy") return;
      for (const [i, ms] of [150, 150, 260].entries()) {
        setFrame(i);
        show("rolling");
        await wait(ms, signal);
      }
      show("happy");
    }

    /** 누웠던 몸을 되돌려 일어난다. */
    async function getUp() {
      for (const i of [1, 0]) {
        setFrame(i);
        show("rolling");
        await wait(150, signal);
      }
    }

    async function live() {
      if (held) return dangle();
      const dropped = at.current.y > 0 && !boxed(at.current);
      const letGo = released.current;
      released.current = false;
      const intoBox = dropped && overBox(at.current);
      if (still) {
        // 움직임을 줄인 환경에서는 돌아다니지 않고 자리만 바꾼다.
        const next = letGo && !intoBox ? (grudge ?? mood) : mood;
        if (!next) put(BOX);
        else if (dropped) put({ x: at.current.x, y: 0 });
        else if (boxed(at.current)) put({ x: HOME, y: 0 });
        setFace(1);
        show(next ?? "boxed");
        if (letGo) onDrop(intoBox);
        return;
      }
      // 누워 있을 때 쓰다듬으면 그대로 누워서 좋아한다.
      if (shape.current === "happy" && mood === "petted") return;
      if (shape.current === "happy" && mood !== "happy") await getUp();
      if (dropped) await fall(intoBox);
      if (!intoBox && (dropped || letGo)) await land();
      if (letGo) {
        if (!intoBox) await breathe();
        onDrop(intoBox);
        if (grudge && !intoBox) return show(grudge);
      }
      if (!mood) return roam(dropped || letGo);
      // 상자 속에서는 나오지 않고 쓰다듬을 받는다.
      if (mood === "petted" && boxed(at.current)) return show("cozy");
      if (boxed(at.current)) await hop({ x: HOME, y: 0 });
      const { left, right } = view();
      if (at.current.x < left - 8) await walk(left, { pace: HURRY });
      if (at.current.x > right + 8) await walk(right, { pace: HURRY });
      if (mood === "happy") return flop();
      show(mood);
    }

    live().catch((e) => {
      if (!signal.aborted) throw e;
    });
    return () => life.abort();
    // face는 드는 동안 바뀌지 않고, grudge와 onDrop은 놓는 순간의 것을 쓴다.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mood, held]);

  function reach(e: PointerEvent) {
    const { room, dot, left, right } = measure(cat.current!);
    const x = left + (e.clientX - room.left) / dot - (face === 1 ? GRIP.x : 72 - GRIP.x);
    const y = (room.bottom - e.clientY) / dot - 7 - (52 - GRIP.y);
    // 방 밖으로 끌어도 고양이는 보이는 곳에 남는다.
    hand.current = {
      x: Math.max(left - 10, Math.min(right - 62, x)),
      y: Math.max(0, Math.min(room.height / dot - 50, y)),
    };
  }

  // 화면에 보이는 방향. 상자 속 그림은 상자에 맞춰 왼쪽을 보고, zzz는 뒤집으면 글자가 거꾸로 된다.
  const facing = INSIDE.includes(pose) || pose === "asleep" ? 1 : face;

  /** 고양이 위에서 좌우로 오가는 손을 센다. 두 번 꺾으면 쓰다듬기다. */
  function stroke(e: PointerEvent<HTMLElement>) {
    const { left, width } = e.currentTarget.getBoundingClientRect();
    const r = rub.current;
    if (e.timeStamp - r.time > PAUSE) Object.assign(r, { x: e.clientX, way: 0, sweeps: 0 });
    r.time = e.timeStamp;
    const way = Math.sign(e.clientX - r.x);
    if (way === r.way) r.x = e.clientX;
    else if (Math.abs(e.clientX - r.x) > (SWEEP * width) / 72) {
      Object.assign(r, { x: e.clientX, way, sweeps: r.sweeps + 1 });
      if (r.sweeps >= 3) {
        onStroke();
        const { top, height } = e.currentTarget.getBoundingClientRect();
        const spot = { id: e.timeStamp, x: ((e.clientX - left) / width) * 100, y: ((e.clientY - top) / height) * 100 - 30 };
        setHearts((all) => [...all.slice(-5), spot]);
      }
    }
    if (r.sweeps < 3) return;
    // 머리가 손 쪽으로 따라간다. 그림이 뒤집혀 있으면 좌우도 바뀐다.
    const side = ((e.clientX - left) / width - 0.5) * facing;
    setFrame(side < -0.17 ? 0 : side > 0.05 ? 2 : 1);
  }

  /** 엉덩이를 눌렀는지. 상자 속에서는 엉덩이가 가려진다. */
  function onRump(e: MouseEvent<HTMLElement>) {
    if (!e.detail || boxed(at.current) || shape.current === "happy" || shape.current === "rolling") return false;
    const { left, width } = e.currentTarget.getBoundingClientRect();
    return ((e.clientX - left) / width - 0.5) * facing > 0.1;
  }

  function pat() {
    onPat();
    setFrame(0);
    clearTimeout(slap.current);
    slap.current = setTimeout(() => setFrame(1), 130);
  }

  function letGo() {
    if (!press.current) return;
    press.current = null;
    if (!dragged.current) return;
    released.current = true;
    setHeld(false);
  }

  return (
    <>
      <svg
        ref={ground}
        viewBox="0 0 72 4"
        shapeRendering="crispEdges"
        aria-hidden="true"
        className="absolute bottom-[calc(6.6*var(--dot))] left-[calc(50%-80*var(--dot))] h-[calc(4*var(--dot))] w-[calc(72*var(--dot))] opacity-0"
      >
        <Rects rects={shadow} />
      </svg>
      <button
        ref={cat}
        type="button"
        aria-label="반대냥 쓰다듬기"
        style={START}
        onPointerDown={(e) => {
          if (e.button) return;
          press.current = { x: e.clientX, y: e.clientY };
          dragged.current = false;
          rub.current.sweeps = 0;
          // 손이 고양이 밖으로 나가도 끌기가 이어진다.
          e.currentTarget.setPointerCapture(e.pointerId);
        }}
        onPointerMove={(e) => {
          if (boxed(at.current)) near.current = performance.now();
          if (!dragged.current) stroke(e);
          if (!press.current) return;
          if (!dragged.current) {
            // 위로 당기거나 멀리 끌면 들린다. 그 안에서 문지르는 것은 쓰다듬기다.
            const dot = e.currentTarget.offsetWidth / 72;
            const [dx, dy] = [e.clientX - press.current.x, e.clientY - press.current.y];
            if (dy > -5 * dot && (rub.current.sweeps > 1 || Math.hypot(dx, dy) < 20 * dot)) return;
            dragged.current = true;
            setHeld(true);
            onLift();
          }
          reach(e);
        }}
        onPointerUp={letGo}
        onPointerCancel={letGo}
        // 끌거나 문지르고 나서 따라오는 click은 누른 것이 아니다. 키보드로 누른 click은 detail이 0이다.
        onClick={(e) => {
          if (e.detail && (dragged.current || rub.current.sweeps > 1)) return;
          if (onRump(e)) pat();
          else onPet(e.currentTarget);
        }}
        className="absolute bottom-[calc(7*var(--dot))] left-[calc(50%-80*var(--dot))] h-[calc(52*var(--dot))] w-[calc(72*var(--dot))] cursor-grab touch-none select-none focus-visible:outline-2 focus-visible:outline-ink active:cursor-grabbing"
      >
        <Cat mood={pose} face={facing} frame={frame} pace={pace} />
        {hearts.map(({ id, x, y }) => (
          <svg
            key={id}
            viewBox="0 0 8 6"
            shapeRendering="crispEdges"
            aria-hidden="true"
            onAnimationEnd={() => setHearts((all) => all.filter((h) => h.id !== id))}
            style={{ left: `${x}%`, top: `${y}%` }}
            className="pointer-events-none absolute -ml-[calc(4*var(--dot))] w-[calc(8*var(--dot))] animate-heart motion-reduce:hidden"
          >
            <Rects rects={heart} />
          </svg>
        ))}
      </button>
    </>
  );
}
