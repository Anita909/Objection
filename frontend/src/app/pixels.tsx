import { useEffect, useRef } from "react";
import { box, drawCat, spinner, STRIDE, thump, type Mood } from "./cat";
import { block, oval, type Rect } from "./rects";

export function Rects({ rects }: { rects: Rect[] }) {
  return rects.map(([fill, x, y, width, height], i) => <rect key={i} {...{ fill, x, y, width, height }} />);
}

// 색은 globals.css의 [data-time]별 변수에서 온다.
const WALL = "var(--wall)";
const LINE = "var(--line)";
const LIGHT = "var(--light)";
const MID = "var(--mid)";

const bookColors = [MID, LINE, LIGHT, LINE, MID, MID, LIGHT, LINE, MID, LINE];

// 가로 -40~200, 가운데는 80. 좁은 화면에서도 20~140은 보인다.
const wall: Rect[] = [
  [WALL, -40, 0, 240, 236],
  // 창으로 들어와 벽에 비친 빛
  ...Array.from({ length: 102 }, (_, i): Rect => ["var(--glow)", 58 - i / 6, 132 + i / 3, 26, 1 / 3]),
  ["var(--floor)", -40, 236, 240, 24],
  [LINE, -40, 235, 240, 1],
  ["var(--sky)", 94, 114, 34, 41],
];

const day: Rect[] = [
  ...oval(104, 124, 5, 5, "#fff3c9"),
  ...block(108, 129, 16, 4, "#f7f8f1", 2),
  ...oval(116, 129, 4.5, 3.6, "#f7f8f1"),
  ...block(95, 138, 13, 3, "#f7f8f1", 1.5),
];

const dusk: Rect[] = [
  ["#8f5468", 94, 123, 34, 8],
  ["#cf6d55", 94, 131, 34, 9],
  ["#ec9c5c", 94, 140, 34, 15],
  ...oval(113, 144, 8, 8, "#fde0a0"),
  ["#ec9c5c", 104, 147, 18, 1],
];

const night: Rect[] = [
  ...oval(113, 128, 8, 8, "#efe6d0"),
  ...oval(109, 126, 7, 7, "var(--sky)"),
  ...[[98, 119], [124, 118], [101, 138], [122, 141]].map(([x, y]): Rect => ["#efe6d0", x, y, 1, 1]),
];

const cityLights: Rect[] = [[96, 150], [104, 147], [104, 151], [111, 152], [118, 149], [121, 152]].map(
  ([x, y]): Rect => ["#e9b44c", x, y, 1, 1],
);

const city: Rect[] = [[94, 7, 148], [102, 5, 145], [109, 6, 150], [116, 8, 147], [125, 3, 151]].map(
  ([x, w, y]): Rect => ["var(--city)", x, y, w, 155 - y],
);

const furniture: Rect[] = [
  // 창틀
  [LINE, 92, 112, 38, 2],
  [LINE, 92, 112, 2, 44],
  [LINE, 128, 112, 2, 44],
  [MID, 90, 155, 42, 2],
  // 전구
  [LINE, 76, 0, 1, 122],
  ["var(--ink)", 75, 122, 3, 3],
  [LINE, 75, 125, 3, 2],
  ...oval(76.5, 130, 3.8, 4, LINE),
  ...oval(75, 130, 0.6, 1.6, LIGHT),
  // 벽 책장
  ...bookColors.map((color, i): Rect => [color, 29 + i * 3, 143 + ((i * 5) % 4), 2, 14 - ((i * 5) % 4)]),
  [MID, 26, 157, 38, 2],
  [LINE, 31, 159, 2, 3],
  [LINE, 57, 159, 2, 3],
  // 러그
  ["var(--rug)", 14, 243, 132, 1],
  ["var(--rug)", 10, 245, 140, 15],
  // 상자가 바닥에 닿은 자리의 그림자
  ...block(76, 244, 63, 5.4, "var(--floor)", 2),
];

export function Room() {
  return (
    <svg
      viewBox="-40 0 240 260"
      shapeRendering="crispEdges"
      aria-hidden="true"
      className="absolute bottom-0 left-1/2 h-[calc(260*var(--dot))] w-[calc(240*var(--dot))] max-w-none -translate-x-1/2"
    >
      <Rects rects={wall} />
      <g className="hidden day:inline">
        <Rects rects={day} />
      </g>
      <g className="hidden dusk:inline">
        <Rects rects={dusk} />
      </g>
      <g className="hidden night:inline">
        <Rects rects={night} />
      </g>
      <Rects rects={city} />
      <g className="hidden night:inline">
        <Rects rects={cityLights} />
      </g>
      <Rects rects={furniture} />
      <g transform="translate(72 198)">
        <Rects rects={box} />
      </g>
    </svg>
  );
}

/** 누워서 한 번 꼼지락거리는 시간(초) */
const WRIGGLE = 2.4;
/** 앞 자세에서 그대로 이어져서, 바뀔 때 몸이 눌리지 않는 자세 */
const STEADY: Mood[] = ["falling", "rising", "rolling", "happy", "patted", "ducked"];
/** 상자 속 자세 */
export const INSIDE: Mood[] = ["boxed", "cozy", "ducked", "wary"];

/** face가 -1이면 오른쪽을 본다. frame은 골라 보여 줄 장면, pace는 걸음 빠르기 */
export function Cat({ mood, face, frame, pace }: { mood: Mood; face: 1 | -1; frame: number; pace: number }) {
  const { rects, gaze, overlay, frames } = drawCat(mood);
  const cat = useRef<HTMLSpanElement>(null);
  const loop = mood === "happy" ? WRIGGLE : STRIDE / pace;

  // 커서(터치면 누른 곳)가 방 안에 있으면 눈이 따라가고, 글씨나 채팅 위로 나가면 정면을 본다. 도트에 맞게 1/3칸씩, 두 칸까지 움직인다.
  useEffect(() => {
    const room = cat.current!.closest("button")!.parentElement!;
    const look = (e: PointerEvent) => {
      const { x, y, width, height } = cat.current!.getBoundingClientRect();
      const inRoom = room.contains(e.target as Node);
      const [dx, dy] = inRoom ? [e.clientX - x - width / 2, e.clientY - y - height / 3] : [0, 0];
      const far = Math.max(Math.hypot(dx, dy), 80);
      cat.current!.style.setProperty("--look-x", `${Math.round((dx / far) * 6) / 3}px`);
      cat.current!.style.setProperty("--look-y", `${Math.round((dy / far) * 6) / 3}px`);
    };
    addEventListener("pointermove", look);
    addEventListener("pointerdown", look);
    return () => {
      removeEventListener("pointermove", look);
      removeEventListener("pointerdown", look);
    };
  }, []);

  return (
    <span
      ref={cat}
      className={`block size-full ${mood === "angry" ? "motion-safe:animate-bristle" : ""}`}
      style={{ scale: `${face} 1`, "--face": face } as React.CSSProperties}
    >
      <svg
        key={mood}
        viewBox="0 0 72 52"
        shapeRendering="crispEdges"
        aria-hidden="true"
        // 상자 속에서는 상자 입구 높이를 기준으로 눌려야 앞면을 덮지 않는다.
        className={`size-full overflow-visible ${mood === "poof" ? "motion-safe:animate-poof" : STEADY.includes(mood) ? "" : "motion-safe:animate-settle"} ${INSIDE.includes(mood) ? "origin-[50%_60%]" : "origin-bottom"}`}
      >
        {/* key가 없으면 앞 장면의 도트를 다시 써서, 낮밤 색 전환이 걸려 색이 번진다. */}
        {frames.length < 8 && (
          <g key={frame}>
            <Rects rects={frames[Math.min(frame, frames.length - 1)] ?? []} />
          </g>
        )}
        {frames.length === 8 &&
          frames.map((legs, i) => (
            <g
              key={i}
              className="step"
              style={{ animationDuration: `${loop}s`, animationDelay: `${(i / frames.length - 1) * loop}s` }}
            >
              <Rects rects={legs} />
            </g>
          ))}
        <Rects rects={rects} />
        {/* 걷거나 뛸 때는 가는 쪽만 본다. */}
        <g className={mood === "walking" || mood === "standing" ? "" : "motion-safe:[translate:calc(var(--look-x,0px)*var(--face))_var(--look-y,0px)]"}>
          <Rects rects={gaze} />
          <g className={mood === "asleep" ? "motion-safe:animate-snore" : "animate-blink opacity-0 motion-reduce:animate-none"}>
            <Rects rects={overlay} />
          </g>
        </g>
        {mood === "thinking" &&
          spinner.map((spoke, i) => (
            <g key={i} className="motion-safe:animate-spoke" style={{ opacity: (i + 1) / 8, animationDelay: `${(i - 8) / 8}s` }}>
              <Rects rects={spoke} />
            </g>
          ))}
        {mood === "sulky" &&
          thump.map(({ name, rects }) => (
            <g key={name} className="tail" data-frame={name}>
              <Rects rects={rects} />
            </g>
          ))}
      </svg>
    </span>
  );
}
