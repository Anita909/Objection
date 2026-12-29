import { useEffect, useRef, useState, type PointerEvent } from "react";
import { SPEED, type Mood } from "./cat";
import { Cat, Rects } from "./pixels";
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
const RESTS: Mood[] = ["idle", "drowsy", "asleep", "happy"];

const shadow = oval(36, 2, 32, 1.8, "var(--floor)");

const move = ({ x, y }: Point) => `calc(${x} * var(--dot)) calc(${-y} * var(--dot))`;
const START = { translate: move(BOX) };

const between = (a: number, b: number) => a + Math.random() * (b - a);
const boxed = ({ x, y }: Point) => x === BOX.x && y === BOX.y;
const overBox = ({ x, y }: Point) => y > BOX.y && Math.abs(x - BOX.x) < 20;

async function frame(signal: AbortSignal) {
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
 * 끌면 들리고, 놓으면 떨어진다. onDrop에는 상자 위에 놓았는지를 알린다.
 */
export function Pet({ mood, onPet, onLift, onDrop }: {
  mood: Mood | null;
  onPet: (cat: HTMLElement) => void;
  onLift: () => void;
  onDrop: (intoBox: boolean) => void;
}) {
  const [pose, setPose] = useState<Mood>("boxed");
  const [face, setFace] = useState<1 | -1>(1);
  const [lean, setLean] = useState(1);
  const [held, setHeld] = useState(false);
  const cat = useRef<HTMLButtonElement>(null);
  const ground = useRef<SVGSVGElement>(null);
  const at = useRef<Point>(BOX);
  const hand = useRef<Point>(BOX);
  const press = useRef<Point | null>(null);
  const dragged = useRef(false);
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
      setPose("sitting");
      await wait(ms, signal);
      while (watching()) await wait(200, signal);
    }

    /** curious면 걷다가도 커서가 움직이면 멈춰 앉아 바라본 뒤 마저 간다. */
    async function walk(to: number, { pace = 1, curious = false } = {}) {
      const way = to < at.current.x ? -1 : 1;
      setFace(way === -1 ? 1 : -1);
      setPose("walking");
      let last = await frame(signal);
      while (at.current.x !== to) {
        const { left, right } = view();
        if (curious && watching() && at.current.x >= left && at.current.x <= right) {
          await sit(0);
          setPose("walking");
          last = await frame(signal);
        }
        const now = await frame(signal);
        const step = (Math.min(now - last, 50) / 1000) * SPEED * pace;
        last = now;
        put({ x: Math.abs(to - at.current.x) <= step ? to : at.current.x + way * step, y: 0 });
      }
    }

    async function hop(to: Point) {
      const from = at.current;
      setFace(to.x < from.x ? 1 : -1);
      setPose("standing");
      const start = await frame(signal);
      for (let t = 0; t < 1; ) {
        t = Math.min(1, ((await frame(signal)) - start) / 450);
        put({ x: from.x + (to.x - from.x) * t, y: from.y + (to.y - from.y) * t + 64 * t * (1 - t) });
      }
      put(to);
    }

    async function fall() {
      const from = at.current;
      const to = overBox(from) ? BOX : { x: from.x, y: 0 };
      const height = from.y - to.y;
      const ms = Math.sqrt(height / 200) * 1000;
      const start = await frame(signal);
      for (let t = 0; t < 1; ) {
        t = Math.min(1, ((await frame(signal)) - start) / ms);
        put({ x: from.x + (to.x - from.x) * t, y: from.y - height * t * t });
      }
      put(to);
    }

    async function dangle() {
      setPose("held");
      for (;;) {
        const now = await frame(signal);
        const { x, y } = at.current;
        const lag = hand.current.x - x;
        const ease = still ? 1 : 0.3;
        put({ x: x + lag * ease, y: y + (hand.current.y - y) * ease });
        // 끌려가는 반대쪽으로 다리가 쏠리고, 가만히 들고 있으면 버둥거린다.
        const kick = Math.abs(lag) > 3 ? -Math.sign(lag) * face : Math.sin(now / 160);
        if (!still) setLean(kick > 0.5 ? 2 : kick < -0.5 ? 0 : 1);
      }
    }

    /** 할 일이 없을 때: 상자에서 쉬다가 나와서 걷고, 뒹굴고, 화면 밖에도 다녀온다. */
    async function roam(dropped: boolean) {
      if (!dropped && !boxed(at.current)) {
        await sit(800);
      }
      for (let leave = dropped; ; leave = false) {
        if (boxed(at.current)) {
          setPose("boxed");
          await wait(between(5000, 10000), signal);
          await hop({ x: HOME, y: 0 });
        }
        const next = Math.random();
        if (leave || next < 0.25) {
          const { left, right } = view();
          const outside = () => (Math.random() < 0.5 ? left - 76 : right + 76);
          // 들렸다 놓여 토라진 길에는 커서를 봐도 멈추지 않는다.
          await walk(outside(), { curious: !leave });
          await wait(between(1500, 4000), signal);
          put({ x: outside(), y: 0 });
        } else if (next < 0.45) {
          await walk(HOME + 10, { curious: true });
          await hop(BOX);
          continue;
        }
        const { left, right } = view();
        await walk(between(left, right), { curious: true });
        await sit(between(800, 2000));
        setPose(RESTS[Math.floor(Math.random() * RESTS.length)]);
        await wait(between(4000, 8000), signal);
      }
    }

    async function live() {
      if (held) return dangle();
      const dropped = at.current.y > 0 && !boxed(at.current);
      if (still) {
        // 움직임을 줄인 환경에서는 돌아다니지 않고 자리만 바꾼다.
        if (!mood) put(BOX);
        else if (dropped) put({ x: at.current.x, y: 0 });
        else if (boxed(at.current)) put({ x: HOME, y: 0 });
        setFace(1);
        setPose(mood ?? "boxed");
        return;
      }
      if (dropped) await fall();
      if (!mood) return roam(dropped);
      if (boxed(at.current)) await hop({ x: HOME, y: 0 });
      const { left, right } = view();
      if (at.current.x < left - 8) await walk(left, { pace: HURRY });
      if (at.current.x > right + 8) await walk(right, { pace: HURRY });
      setPose(mood);
    }

    live().catch((e) => {
      if (!signal.aborted) throw e;
    });
    return () => life.abort();
    // face는 드는 동안 바뀌지 않는다.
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

  function letGo() {
    if (!press.current) return;
    press.current = null;
    if (!dragged.current) return;
    setHeld(false);
    onDrop(overBox(at.current));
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
        }}
        onPointerMove={(e) => {
          if (!press.current) return;
          if (!dragged.current) {
            if (Math.hypot(e.clientX - press.current.x, e.clientY - press.current.y) < 6) return;
            e.currentTarget.setPointerCapture(e.pointerId);
            dragged.current = true;
            setHeld(true);
            onLift();
          }
          reach(e);
        }}
        onPointerUp={letGo}
        onPointerCancel={letGo}
        onPointerLeave={() => {
          if (!dragged.current) press.current = null;
        }}
        // 끌고 나서 따라오는 click은 쓰다듬기가 아니다. 키보드로 누른 click은 detail이 0이다.
        onClick={(e) => {
          if (!dragged.current || !e.detail) onPet(e.currentTarget);
        }}
        className="absolute bottom-[calc(7*var(--dot))] left-[calc(50%-80*var(--dot))] h-[calc(52*var(--dot))] w-[calc(72*var(--dot))] cursor-grab touch-none select-none focus-visible:outline-2 focus-visible:outline-ink active:cursor-grabbing"
      >
        {/* 상자 속 그림은 상자에 맞춰 왼쪽을 보고, zzz는 뒤집으면 글자가 거꾸로 된다. */}
        <Cat mood={pose} face={pose === "boxed" || pose === "asleep" ? 1 : face} lean={lean} pace={mood ? HURRY : 1} />
      </button>
    </>
  );
}
