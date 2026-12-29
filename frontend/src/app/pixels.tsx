import { drawCat, spinner, thump, type Mood } from "./cat";
import { block, oval, type Rect } from "./rects";

function Rects({ rects }: { rects: Rect[] }) {
  return rects.map(([fill, x, y, width, height], i) => <rect key={i} {...{ fill, x, y, width, height }} />);
}

// 색은 globals.css의 [data-time]별 변수에서 온다.
const WALL = "var(--wall)";
const LINE = "var(--line)";
const LIGHT = "var(--sofa-light)";
const MID = "var(--sofa-mid)";
const DARK = "var(--sofa-dark)";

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
  ["var(--rug)", 14, 250, 132, 1],
  ["var(--rug)", 10, 252, 140, 8],
  // 소파
  ...block(29, 172, 102, 58, MID, 8),
  ...block(31, 174, 98, 46, LIGHT, 6),
  [MID, 32, 219, 96, 2],
  [LIGHT, 32, 221, 96, 7],
  [MID, 29, 228, 102, 14],
  [DARK, 29, 228, 102, 1],
  [DARK, 80, 229, 1, 13],
  ...block(21, 199, 12, 43, MID, 5),
  ...block(127, 199, 12, 43, MID, 5),
  ...block(24.5, 200.5, 5, 1.4, LIGHT, 0.7),
  ...block(130.5, 200.5, 5, 1.4, LIGHT, 0.7),
  [DARK, 32, 204, 1, 24],
  [DARK, 127, 204, 1, 24],
  [DARK, 21, 242, 118, 2],
  [DARK, 26, 244, 5, 4],
  [DARK, 129, 244, 5, 4],
  // 빨간 쿠션
  ...block(36, 206, 16, 16, "#b8371c", 3),
  ...[37, 51].flatMap((x) => [...oval(x, 207, 1.8, 1.8, "#b8371c"), ...oval(x, 221, 1.8, 1.8, "#b8371c")]),
  ...block(39, 219.4, 10, 1.2, "#8a2817", 0.6),
  ...oval(44, 213, 1, 1, "#8a2817"),
  // 고양이 그림자
  ...oval(82, 226.4, 32, 1.6, MID),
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
    </svg>
  );
}

export function Cat({ mood }: { mood: Mood }) {
  const { rects, overlay } = drawCat(mood);
  return (
    <svg
      key={mood}
      viewBox="0 0 72 52"
      shapeRendering="crispEdges"
      aria-hidden="true"
      className={`size-full origin-bottom overflow-visible ${mood === "poof" ? "motion-safe:animate-poof" : "motion-safe:animate-settle"}`}
    >
      <Rects rects={rects} />
      <g className={mood === "asleep" ? "motion-safe:animate-snore" : "animate-blink opacity-0 motion-reduce:animate-none"}>
        <Rects rects={overlay} />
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
  );
}
