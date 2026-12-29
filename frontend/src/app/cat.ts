import { blob, block, limb, oval, polygon, ring, silhouette, type Rect } from "./rects";

const FUR = "#0e0f16";
const FOLD = "#3a3d4d";
const WHITE = "#fbf8ef";
const RED = "#b8371c";
const DROP = "#6f9fb0";
const SLATE = "#4b6973";

export type Mood = "idle" | "thinking" | "drowsy" | "asleep" | "listening" | "happy" | "doubt" | "objection" | "sulky" | "poof" | "sorry" | "boxed" | "startled" | "sitting" | "standing" | "walking" | "held" | "angry";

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

/** 검은 테두리를 두른 상자 한 면 */
const panel = (...points: [number, number][]): Rect[] => [
  ...polygon(points, WHITE),
  ...points.flatMap((p, i) => line([p, points[(i + 1) % points.length]], FUR, 0.6)),
];

const RIM = 31;
/** 고양이 몸에 꼭 맞는 상자. boxed 자세와 같은 좌표를 쓰고, 고양이가 나가도 방에 남는다. */
export const box: Rect[] = [
  ...polygon([[12, RIM - 5], [59, RIM - 5], [62, RIM], [9, RIM]], FOLD),
  ...line([[12, RIM - 5], [59, RIM - 5]], FUR, 0.6),
  ...panel([9, RIM], [62, RIM], [62, 49.4], [9, 49.4]),
  // 바깥으로 접힌 날개
  ...panel([9, RIM], [62, RIM], [60.6, RIM + 6], [10.4, RIM + 6]),
  ...panel([12, RIM - 5], [9, RIM], [2, RIM + 3], [5, RIM - 2]),
  ...panel([59, RIM - 5], [66, RIM - 2], [69, RIM + 3], [62, RIM]),
];

/** 네 발로 선 몸. 다리와 꼬리는 걸을 때 따로 움직인다. */
const trunk = (): Rect[] => body([limb([[24, 35], [40, 33.4], [54, 34.6]], 7.6, 8.8), ...head(21, 28, 0.94)]);

const REACH = 5; // 한 발이 몸 앞뒤로 나가는 거리
const GROUNDED = 0.6; // 한 걸음에서 발이 땅에 붙어 있는 비율
/** 한 걸음(초)과 그때 발이 미끄러지지 않는 속도(도트/초) */
export const STRIDE = 0.9;
export const SPEED = (2 * REACH) / (GROUNDED * STRIDE);

/** 걷는 다리와 꼬리의 한 장면. phase는 0~1, null이면 가만히 선다. */
const gait = (phase: number | null): Rect[] => {
  const leg = (hip: number, offset: number) => {
    const t = ((phase ?? 0) + offset) % 1;
    const back = t < GROUNDED ? t / GROUNDED : 1 - (t - GROUNDED) / (1 - GROUNDED);
    const lift = t < GROUNDED ? 0 : 3.4 * Math.sin((Math.PI * (t - GROUNDED)) / (1 - GROUNDED));
    const dx = phase === null ? 0 : (back * 2 - 1) * REACH;
    return silhouette([limb([[hip, 37], [hip + dx * 0.4 - lift * 0.5, 42.6 - lift * 0.4], [hip + dx, 47.6 - lift]], 3.4, 2.4)], FUR, [8, 30, 70, 50]);
  };
  const sway = phase === null ? 0 : 1.6 * Math.sin(phase * 2 * Math.PI);
  return [
    ...leg(20.5, 0.75), ...leg(27.5, 0.25), ...leg(48.5, 0.5), ...leg(56, 0),
    ...silhouette([limb([[59, 31], [65, 25], [66 + sway * 0.4, 14], [64 + sway, 5]], 3.2, 2)], FUR, [52, -2, 72, 38]),
  ];
};

/** 들리거나 화났을 때의 살짝 기운 얼굴. y는 얼굴 가운데 높이이고, 이어질 몸을 함께 받아 한 덩어리로 찍는다. */
const tilted = (y: number, rest: Shapes): Rect[] => [
  ...silhouette([
    blob(16, y, 11.75, 10.5),
    limb([[10.5, y - 6], [3.5, y - 14.75]], 5, 0.7, 1.5),
    limb([[19.75, y - 8.5], [14.75, y - 21]], 6.25, 0.7, 1.5),
    ...rest,
  ], FUR, [-10, -12, 72, 50]),
  // 수염
  ...line([[27.75, y - 0.4], [30.75, y - 1.2]], WHITE, 0.4),
  ...line([[27.75, y + 1.6], [31, y + 2.2]], WHITE, 0.4),
  ...line([[1, y + 4], [5.25, y + 4.75]], FUR, 0.4),
  ...line([[2, y + 8.25], [6, y + 6.75]], FUR, 0.4),
];

/** 곧게 뻗은 네 다리. lean만큼 발끝이 쏠린다. */
const stilts = (hips: number[], lean = 0): Rect[] =>
  hips.flatMap((x, i) => {
    const foot = i === 2 ? 46.6 : 47.6; // 뒤쪽 먼 발은 조금 위에 보인다
    return silhouette([limb([[x, 34], [x + lean * 0.3, 41], [x + lean, foot]], 3, 2.4)], FUR, [14, 30, 68, 50]);
  });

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

  // 꼬리가 펑 부풀어 오른 채 공중으로 펄쩍 뛰었다
  poof: () => [
    ...body([
      // 높게 치솟은 아치형 등과 뻗은 네 다리
      limb([[28, 31], [35, 21], [44, 21], [50, 29]], 7.5, 7, 2.5),
      // 등 털이 곤두선 뾰족 가시들
      limb([[31, 24], [30, 17]], 2.2, 0.5, 1),
      limb([[37, 20], [38, 12.5]], 2.3, 0.5, 1),
      limb([[44, 20], [46, 13]], 2.2, 0.5, 1),
      // 공중에 뜬 네 다리
      limb([[25, 32], [20, 41.5]], 3, 2.2, 1.5),
      limb([[30, 32], [29, 43]], 3, 2.2, 1.5),
      limb([[45, 31], [45, 42.5]], 3.2, 2.2, 1.5),
      limb([[50, 30], [56, 41]], 3.1, 2.2, 1.5),
      // 꼬리펑 (병솔처럼 굵게 부풀고 털이 사방으로 뻗음)
      limb([[51, 28], [58, 18], [59, 8.5]], 6.2, 5.2, 1.5),
      limb([[55, 24], [64, 23]], 2.2, 0.5, 0.8),
      limb([[58, 18], [67, 16]], 2.4, 0.5, 0.8),
      limb([[59, 12], [67.5, 9.5]], 2.3, 0.5, 0.8),
      limb([[56, 11], [50.5, 5.5]], 2.2, 0.5, 0.8),
      limb([[53, 18], [48.5, 14]], 2, 0.5, 0.8),
      // 머리 + 젖힌 비행기 귀
      blob(22, 22, 10.5, 8.4),
      limb([[15, 19], [6, 13.5]], 4.4, 0.8, 1.5),
      limb([[28, 18], [34, 10.5]], 4.4, 0.8, 1.5),
    ]),
    // 깜짝 놀란 큰 눈과 작은 입
    ...ring(17.5, 22.2, 3.6, 4, WHITE),
    ...ring(26.2, 21.8, 3.6, 4, WHITE),
    ...oval(22, 26.2, 1.5, 1.3, RED),
    // 놀람 번개 표시 (머리 옆)
    ...line([[9, 6.5], [12.5, 10]], RED, 0.8),
    ...line([[16.5, 4.5], [17.5, 9]], RED, 0.8),
    // 점프 흔적 (발 아래)
    ...line([[21, 45.5], [21, 48.5]], SLATE, 0.65),
    ...line([[30, 46], [30, 49]], SLATE, 0.65),
    ...line([[45, 46], [45, 49]], SLATE, 0.65),
    ...line([[55, 44.5], [55, 48]], SLATE, 0.65),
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
    ...silhouette([blob(49, 26, 2.4, 2.4), limb([[49, 25], [49, 20.5]], 1.8, 0.3)], DROP, [44, 18, 54, 30]),
  ],

  // 상자를 빈틈없이 채우고 앞을 빤히 본다. 상자(box)는 방에 따로 있어, 앞면에 가리는 아래쪽은 그리지 않는다
  boxed: () =>
    silhouette([...head(22.5, 16.5, 0.88), blob(43, 21, 19, 12.5), blob(35.5, 30, 26.4, 13)], FUR, [-10, -6, 72, RIM]),

  // 꼬리를 옆에 두고 앉아 앞을 본다
  sitting: () => body([
    ...head(28, 25, 1.02),
    blob(31, 40, 12, 10.5),
    blob(32, 46.5, 14.5, 4.5),
    limb([[43, 47], [53, 47.4], [59, 44], [59, 38]], 3, 2),
  ]),
  standing: () => [...trunk(), ...gait(null)],
  walking: trunk,

  // 등을 잡혀 몸통이 앞뒤로 길게 흘러내렸다. 다리는 reels가 그린다
  held: () => tilted(25.75, [
    limb([[28.4, 34], [28.8, 25.3], [33, 17.6], [41.6, 14.6], [50.2, 17.6], [54.2, 25.3], [54.4, 34]], 6.2, 6.2, 1.5),
    limb([[56.6, 28.3], [58, 18.6], [59, 0.6]], 2.8, 2.2),
  ]),

  // 등을 세우고 꼬리를 부풀렸다
  angry: () => [
    ...tilted(30.75, [
      limb([[27.6, 35], [32, 26.6], [42.6, 23], [51.6, 28], [53.6, 37]], 6, 5.4),
      limb([[34, 24], [43, 22.6], [50, 26]], 7.6, 7.6),
      limb([[54, 34], [57, 20], [59, 10], [60, -2]], 4.6, 0.9),
      ...([[57, 20, 51.6, 14.6], [58, 13, 52.6, 7], [57, 21, 64.4, 15.6], [58.6, 13, 66, 7.6], [59, 7, 55.4, 1], [59, 7, 64.4, 1.4]] as const).map(
        ([x, y, tipX, tipY]) => limb([[x, y], [tipX, tipY]], 3, 0.5, 1),
      ),
    ]),
    ...stilts([25.6, 31.4, 49.4, 55.4]),
    ...ring(10.5, 31, 4, 4.5, WHITE, [-1, 0.5]),
    ...ring(20.75, 29, 4.25, 4.75, WHITE, [-1, -0.5]),
    ...vein(4.4, 31, 7),
  ],

  // 할 말을 잃고 털을 세우며 펄쩍 뛰었다. 바닥에는 그림자만 남았다
  startled: () => [
    ...silhouette([
      blob(29.6, 7.6, 10.4, 6.8),
      limb([[23.6, 4], [20, -3.4]], 3.8, 0.7, 1.5),
      limb([[35.4, 4], [38.4, -4]], 3.8, 0.7, 1.5),
      limb([[31, 17], [38, 18.5], [45.4, 19]], 8, 7.6),
      limb([[27.4, 20], [22, 29], [17, 36]], 5, 2.8),
      blob(15.6, 36.6, 3.8, 2.4, 1.5),
      limb([[40.6, 24], [40, 36]], 3.8, 2.8),
      blob(39, 37, 4, 2.4, 1.5),
      limb([[48, 20], [52, 28], [55, 35.4]], 5, 2.8),
      blob(54.8, 36, 3.6, 2.4, 1.5),
      // 부푼 꼬리
      limb([[46.6, 14], [49.4, 6], [51.6, 0], [54, -7.6]], 5.4, 0.9),
      ...([[49, 7, 43.8, 2.4], [51, 1, 47.2, -3.8], [51, 2, 59, -3], [50, 7, 58, 3.2], [49, 11, 55.4, 8.8]] as const).map(
        ([x, y, tipX, tipY]) => limb([[x, y], [tipX, tipY]], 3.4, 0.5, 1),
      ),
    ], FUR, [-10, -9, 72, 50]),
    ...oval(38, 47.8, 16.5, 2, FUR),
  ],
};

type Eye = [x: number, y: number, rx: number, ry: number];
/** 커서를 따라 통째로 움직이는 눈. 두 칸까지 움직여도 얼굴 안에 남는 자리에 둔다. 감거나 찡그린 눈은 자세에 직접 그린다. */
const eyes: Partial<Record<Mood, Eye[]>> = {
  idle: [[39.8, 43, 3.7, 3.7], [51.5, 41, 3.7, 3.7]],
  listening: [[20, 39, 4.2, 4.8], [34, 37.2, 4.2, 4.8]],
  thinking: [[16.9, 23, 3.2, 3.2], [27.7, 23.2, 3.4, 3.4]],
  objection: [[19, 27, 4, 4], [31.4, 27, 4, 4]],
  sorry: [[16.5, 40, 3.8, 3.8], [29.5, 40, 3.8, 3.8]],
  startled: [[24.9, 7.8, 2.8, 3.8], [32.7, 7.8, 2.8, 3.8]],
  boxed: [[16.4, 17, 3.9, 3.9], [28.2, 17, 3.9, 3.9]],
  sitting: [[20.2, 27, 4, 4], [32.4, 27, 4, 4]],
  standing: [[15, 29, 3.8, 3.8], [26.6, 29, 3.8, 3.8]],
  walking: [[15, 29, 3.8, 3.8], [26.6, 29, 3.8, 3.8]],
  held: [[11, 25.75, 3.25, 4.5], [20.5, 24, 3.5, 4.75]],
};

const z = (x: number, y: number, s: number): Rect[] => line([[x, y], [x + s, y]], SLATE, 0.5)
  .concat(line([[x + s, y], [x, y + s]], SLATE, 0.5), line([[x, y + s], [x + s, y + s]], SLATE, 0.5));

const lids = (mood: Mood): Rect[] =>
  eyes[mood]!.flatMap(([x, y, rx, ry]) => [...oval(x, y, rx + 0.4, ry + 0.4, FUR), ...shut(x, y)]);

/** 잘 때는 zzz, 깨어 있을 땐 깜빡이는 눈꺼풀이다. */
const overlays: Partial<Record<Mood, () => Rect[]>> = {
  asleep: () => [...z(46, 17, 4), ...z(54, 8, 5)],
  idle: () => lids("idle"),
  listening: () => lids("listening"),
  boxed: () => lids("boxed"),
  sorry: () => lids("sorry"),
  sitting: () => lids("sitting"),
  standing: () => lids("standing"),
  walking: () => lids("walking"),
};

/** 장면을 넘기는 부분. walking은 차례로 넘기고, held는 다리가 쏠린 쪽(앞, 가운데, 뒤)을 고른다. */
const reels: Partial<Record<Mood, () => Rect[][]>> = {
  walking: () => Array.from({ length: 8 }, (_, i) => gait(i / 8)),
  held: () => [-4, 0, 4].map((lean) => stilts([25.4, 31.6, 51.2, 57.4], lean)),
};

/** thinking 이마의 로딩 표시. 살 8개를 차례로 밝힌다. */
export const spinner: Rect[][] = Array.from({ length: 8 }, (_, i) => {
  const [dx, dy] = [Math.sin((i * Math.PI) / 4), -Math.cos((i * Math.PI) / 4)];
  return line([[21 + dx * 3, 14.2 + dy * 3], [21 + dx * 4.6, 14.2 + dy * 4.6]], WHITE, 0.75);
});

/** 만화식 핏대 표시 */
const vein = (size: number, cx = 25, cy = 8): Rect[] =>
  [[1, 1], [1, -1], [-1, 1], [-1, -1]].flatMap(([sx, sy]) =>
    line(([[0.24, 1], [0.34, 0.34], [1, 0.24]] as const).map(([x, y]) => [cx + sx * x * size, cy + sy * y * size]), RED, size * 0.13),
  );

/** 삐진 꼬리 세 장(듦, 중간, 바닥). 돌리면 도트가 뭉개져서 장면을 넘긴다. 내려칠 때 핏대가 커진다. */
export const thump: { name: string; rects: Rect[] }[] = [
  { name: "up", rects: [...body([limb([[30, 45], [18, 44.6], [8, 38], [5, 27], [9, 17]], 4, 2.2)]), ...vein(5)] },
  { name: "mid", rects: [...body([limb([[30, 45], [17, 46], [5, 42.6], [-2.6, 34], [-3.6, 26]], 4, 2.2)]), ...vein(5)] },
  { name: "down", rects: [...body([limb([[30, 45], [20, 47], [10, 47.8], [-6, 47.8]], 4, 2.2)]), ...vein(7)] },
];

type Drawing = { rects: Rect[]; gaze: Rect[]; overlay: Rect[]; frames: Rect[][] };
const drawn: Partial<Record<Mood, Drawing>> = {};

export function drawCat(mood: Mood): Drawing {
  const open = eyes[mood] ?? [];
  return (drawn[mood] ??= {
    rects: poses[mood](),
    gaze: open.flatMap(([x, y, rx, ry]) => [...oval(x, y, rx, ry, WHITE), ...oval(x, y, rx - 4 / 3, ry - 4 / 3, FUR)]),
    overlay: overlays[mood]?.() ?? [],
    frames: reels[mood]?.() ?? [],
  });
}
