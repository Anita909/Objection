import { blob, block, limb, oval, ring, silhouette, type Rect } from "./rects";

const FUR = "#0e0f16";
const FOLD = "#3a3d4d";
const WHITE = "#fbf8ef";
const RED = "#b8371c";
const DROP = "#6f9fb0";
const SLATE = "#4b6973";

export type Mood = "idle" | "thinking" | "drowsy" | "asleep" | "listening" | "happy" | "doubt" | "objection" | "sulky" | "sorry";

// 표정보다 자세로 감정을 나눈다. 바닥은 y=50.
type Shapes = Parameters<typeof silhouette>[0];
const body = (shapes: Shapes): Rect[] => silhouette(shapes, FUR, [-10, -6, 72, 50]);
const line = (points: [number, number][], color: string, r = 0.8): Rect[] =>
  silhouette([limb(points, r)], color, [-10, -6, 82, 50]);

/** 큰 귀가 달린 머리 */
const head = (x: number, y: number, size = 1): Shapes => {
  const s = (v: number) => v * size;
  return [
    blob(x, y, s(15), s(10)),
    limb([[x - s(7.5), y - s(3)], [x - s(10.5), y - s(15.5)]], s(6.4), 0.8, 2),
    limb([[x + s(7.5), y - s(3)], [x + s(10.5), y - s(15.5)]], s(6.4), 0.8, 2),
  ];
};

const arc = (cx: number, cy: number, sag: number): Rect[] =>
  line([-1, -0.6, 0, 0.6, 1].map((t) => [cx + t * 3.8, cy + sag * (0.5 - t * t)]), WHITE, 0.5);
const shut = (cx: number, cy: number): Rect[] => arc(cx, cy, 1.6);

const beans = (cx: number, cy: number): Rect[] => [
  ...oval(cx, cy, 1.4, 1.6, WHITE),
  ...[[-1.9, 1.6], [-0.7, 2.6], [0.8, 2.6], [2, 1.6]].flatMap(([x, y]) => oval(cx + x, cy + y, 0.5, 0.5, WHITE)),
];

/** 그림을 왼쪽으로 90도 돌려 바닥(y=50)에 내려놓고 가로 가운데(x=36)에 맞춘다. */
const layDown = (rects: Rect[]): Rect[] => {
  const left = Math.min(...rects.map(([, x]) => x));
  const top = Math.min(...rects.map(([, , y]) => y));
  const bottom = Math.max(...rects.map(([, , y, , h]) => y + h));
  const shift = Math.round(36 - (top + bottom) / 2);
  return rects.map(([color, x, y, w, h]) => [color, y + shift, 50 - (x - left) - w, h, w]);
};

const poses: Record<Mood, () => Rect[]> = {
  // 얼굴을 바닥에 붙이고 엉덩이와 꼬리만 들었다
  idle: () => [
    ...body([
      limb([[27.7, 26], [27.7, 17], [30.4, 9.4], [36.3, 3], [38.6, -1]], 4.6, 3.2),
      blob(28.5, 39, 21, 16.4),
      blob(14, 42.5, 7.5, 6.5),
      blob(40, 43, 13, 7),
      blob(51, 41.2, 12.5, 7.8),
      limb([[54.5, 37.5], [61.5, 31]], 4.6, 0.7, 2),
    ]),
    // 몸과 겹친 앞쪽 귀
    ...line([[31.4, 36.2], [27.7, 37.4], [25.8, 39], [27, 40.6], [30, 41.3]], WHITE, 0.4),
    ...ring(39.8, 43, 3.7, 3.7, WHITE),
    ...ring(51.5, 41, 3.7, 3.7, WHITE),
  ],

  // 납작 엎드려 눈만 커졌다
  listening: () => [
    ...body([
      blob(27.4, 38, 17.5, 13),
      blob(46, 45, 16, 10),
      blob(35, 48, 28, 3),
      limb([[13.5, 32], [8.5, 22]], 5.6, 0.8, 2),
      limb([[37, 28], [42.5, 17]], 5.6, 0.8, 2),
    ]),
    ...ring(20, 39, 4.2, 4.8, WHITE),
    ...ring(34, 37.2, 4.2, 4.8, WHITE),
    ...block(53, 9, 4, 9, FUR, 1),
    ...block(53, 20.5, 4, 3.5, FUR, 1),
  ],

  // 몸을 둥글게 말고 구르는 그림을 옆으로 눕혔다
  happy: () => layDown([
    ...body([
      limb([[36, 6], [28, 12], [24.5, 23], [27, 35]], 8.2, 10.4),
      limb([[36, 1], [46, 0.5], [53, 8], [53, 16], [48.5, 23]], 3.2, 2),
      limb([[39, 8], [41.6, 20]], 5.4, 2.9),
      blob(33.5, 35, 11.5, 8.4),
      limb([[30, 39], [36, 49.6]], 5.4, 0.7, 1.5),
      limb([[38, 36.5], [45, 45.6]], 5, 0.7, 1.5),
      limb([[23, 37], [23.4, 46.6]], 5.6, 3.2),
      limb([[38, 30], [51, 36]], 4.6, 2.9),
    ]),
    ...ring(30.4, 37.4, 3.2, 3.2, WHITE),
    ...ring(37.2, 33, 3.2, 3.2, WHITE),
    ...beans(28.5, 13),
    ...beans(41.5, 18.4),
    ...beans(23.3, 44.6),
    ...beans(50.2, 34.4),
  ]),

  // 앉아서 생각한다. 이마에서 spinner가 돈다
  thinking: () => [
    ...body([
      blob(24, 19.5, 14, 11.5),
      limb([[15.5, 14], [14.2, 2]], 5.4, 0.8, 2),
      limb([[31.5, 13], [30, 2]], 6.4, 0.8, 2),
      blob(28, 38, 13.6, 14.5),
      blob(28, 45.5, 14.6, 5.5),
      limb([[39, 47.4], [49, 46.6], [58, 47.4]], 2.6, 0.6),
    ]),
    ...ring(15.6, 24, 3.2, 3.2, WHITE),
    ...ring(26.4, 24.2, 3.4, 3.4, WHITE),
  ],

  // 식빵을 굽다가 눈이 감긴다
  drowsy: () => [
    ...body([
      blob(43, 41, 20, 10.5),
      blob(26, 46, 16, 5),
      ...head(23, 37),
      limb([[58, 45], [66, 47], [70, 47]], 3.2, 2),
    ]),
    ...ring(16, 38, 4.6, 4.6, WHITE, [0.4, 0]),
    ...ring(30, 38, 4.6, 4.6, WHITE, [0.4, 0]),
  ],

  // 몸을 말고 잔다
  asleep: () => [
    ...body([
      blob(43, 40, 20, 11.5),
      blob(26, 47, 16, 4),
      ...head(22, 40, 0.92),
      limb([[58, 44], [48, 48], [34, 48]], 4, 2.6),
    ]),
    ...line([[60, 38], [54, 43.5], [44, 44.6], [36, 45]], FOLD, 0.4),
    ...shut(16, 41),
    ...shut(28.5, 41),
  ],

  // 가다 말고 멈춰서 꼬리로 물음표를 만든다
  doubt: () => [
    ...body([
      limb([[24, 36], [40, 34], [54, 35]], 8, 9.5),
      ...head(21, 29),
      limb([[19, 40], [18, 48]], 3.2, 2.8),
      limb([[30, 40], [31, 48]], 3.2, 2.8),
      limb([[48, 40], [47, 48]], 3.6, 2.8),
      limb([[57, 40], [59, 48]], 3.6, 2.8),
      limb([[60, 31], [66, 22], [66, 11], [58, 7], [54, 13]], 3.2, 2),
    ]),
    ...ring(14, 31, 4.6, 4.6, WHITE, [0.2, 0.12]),
    ...ring(28, 30, 5.6, 5.6, WHITE),
  ],

  // 말똥말똥한 얼굴로 볼 옆에 작은 팻말을 든다
  objection: () => [
    ...body([
      ...head(27, 25, 1.04),
      blob(27, 41, 12.5, 9.5),
      blob(27, 46.5, 14, 4.5),
      limb([[15, 46], [7, 46], [4, 40], [7, 35]], 3, 2),
    ]),
    ...ring(19, 27, 4, 4, WHITE),
    ...ring(31.4, 27, 4, 4, WHITE),
    ...oval(47.4, 24.6, 8.4, 8.4, FUR),
    ...oval(47.4, 24.6, 7.4, 7.4, WHITE),
    ...line([[44.7, 21.9], [50.1, 27.3]], RED, 1.1),
    ...line([[50.1, 21.9], [44.7, 27.3]], RED, 1.1),
    ...block(46.4, 32, 2, 9, FUR, 0.6),
    ...body([limb([[36, 42], [41, 42], [47, 40.4]], 3.4, 3)]),
  ],

  // 등을 돌리고 앉아 고개까지 휙 돌렸다. 꼬리는 thump가 따로 그린다
  sulky: () => [
    ...body([
      blob(36, 39.5, 14.5, 13),
      blob(37, 46.5, 15, 4.5),
      limb([[37, 34], [45, 21]], 10.5, 8.5),
      limb([[48, 30], [50.5, 47]], 5, 3.4),
      blob(48, 14.5, 12, 10.5),
      blob(58.5, 18.6, 4, 3.8),
      limb([[41.5, 9], [38.4, -3]], 5.2, 0.8, 2),
      limb([[55, 9.5], [62.6, 1.2]], 5, 0.8, 2),
    ]),
    // 웅크린 뒷다리
    ...line([[43.6, 35.5], [47, 40], [46.4, 45], [43, 47.8]], FOLD, 0.4),
  ],

  // 귀를 접고 바닥에 붙었다
  sorry: () => [
    ...body([
      blob(44, 45, 20, 7),
      blob(23, 41, 15, 9),
      limb([[14, 38.5], [2, 40]], 4.6, 0.8, 2),
      limb([[32, 38.5], [45, 35]], 4.6, 0.8, 2),
      blob(17, 48, 4, 2.8, 1.5),
      blob(29, 48, 4, 2.8, 1.5),
      limb([[60, 47], [70, 48]], 2.8, 2),
    ]),
    ...ring(16.5, 40, 3.8, 3.8, WHITE),
    ...ring(29.5, 40, 3.8, 3.8, WHITE),
    ...silhouette([blob(49, 26, 2.4, 2.4), limb([[49, 25], [49, 20.5]], 1.8, 0.3)], DROP, [44, 18, 54, 30]),
  ],
};

const z = (x: number, y: number, s: number): Rect[] => line([[x, y], [x + s, y]], SLATE, 0.5)
  .concat(line([[x + s, y], [x, y + s]], SLATE, 0.5), line([[x, y + s], [x + s, y + s]], SLATE, 0.5));

const lids = (...eyes: [x: number, y: number, rx: number, ry?: number][]): Rect[] =>
  eyes.flatMap(([x, y, rx, ry = rx]) => [...oval(x, y, rx + 0.4, ry + 0.4, FUR), ...shut(x, y)]);

/** 잘 때는 zzz, 깨어 있을 땐 깜빡이는 눈꺼풀이다. */
const overlays: Partial<Record<Mood, () => Rect[]>> = {
  asleep: () => [...z(46, 17, 4), ...z(54, 8, 5)],
  idle: () => lids([39.8, 43, 3.7], [51.5, 41, 3.7]),
  listening: () => lids([20, 39, 4.2, 4.8], [34, 37.2, 4.2, 4.8]),
  sorry: () => lids([16.5, 40, 3.8], [29.5, 40, 3.8]),
};

/** thinking 이마의 로딩 표시. 살 8개를 차례로 밝힌다. */
export const spinner: Rect[][] = Array.from({ length: 8 }, (_, i) => {
  const [dx, dy] = [Math.sin((i * Math.PI) / 4), -Math.cos((i * Math.PI) / 4)];
  return line([[21 + dx * 3, 14.2 + dy * 3], [21 + dx * 4.6, 14.2 + dy * 4.6]], WHITE, 0.75);
});

/** 만화식 핏대 표시 */
const vein = (size: number): Rect[] =>
  [[1, 1], [1, -1], [-1, 1], [-1, -1]].flatMap(([sx, sy]) =>
    line(([[0.24, 1], [0.34, 0.34], [1, 0.24]] as const).map(([x, y]) => [25 + sx * x * size, 8 + sy * y * size]), RED, size * 0.13),
  );

/** 삐진 꼬리 세 장(듦, 중간, 바닥). 돌리면 도트가 뭉개져서 장면을 넘긴다. 내려칠 때 핏대가 커진다. */
export const thump: { name: string; rects: Rect[] }[] = [
  { name: "up", rects: [...body([limb([[30, 45], [18, 44.6], [8, 38], [5, 27], [9, 17]], 4, 2.2)]), ...vein(5)] },
  { name: "mid", rects: [...body([limb([[30, 45], [17, 46], [5, 42.6], [-2.6, 34], [-3.6, 26]], 4, 2.2)]), ...vein(5)] },
  { name: "down", rects: [...body([limb([[30, 45], [20, 47], [10, 47.8], [-6, 47.8]], 4, 2.2)]), ...vein(7)] },
];

type Drawing = { rects: Rect[]; overlay: Rect[] };
const drawn: Partial<Record<Mood, Drawing>> = {};

export function drawCat(mood: Mood): Drawing {
  return (drawn[mood] ??= { rects: poses[mood](), overlay: overlays[mood]?.() ?? [] });
}
