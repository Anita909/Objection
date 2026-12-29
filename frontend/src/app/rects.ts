export type Rect = [color: string, x: number, y: number, w: number, h: number];
type Point = [number, number];

// 그림 좌표 1칸을 3등분해 찍는다. --dot이 3px이면 도트는 1px이다.
const STEP = 1 / 3;

/** inside가 참인 곳을 가로줄로 채운다. */
function fill(box: [number, number, number, number], color: string, inside: (x: number, y: number) => boolean): Rect[] {
  const [x0, y0, x1, y1] = box.map((v) => Math.round(v / STEP));
  const rects: Rect[] = [];
  for (let y = y0; y < y1; y++) {
    let start: number | null = null;
    for (let x = x0; x <= x1; x++) {
      const on = x < x1 && inside((x + 0.5) * STEP, (y + 0.5) * STEP);
      if (on && start === null) start = x;
      if (!on && start !== null) {
        rects.push([color, start * STEP, y * STEP, (x - start) * STEP, STEP]);
        start = null;
      }
    }
  }
  return rects;
}

/** 모서리가 둥근 사각형 */
export function block(x: number, y: number, w: number, h: number, color: string, r = 1): Rect[] {
  const corner = (top: number) =>
    fill([x, top, x + w, top + r], color, (px, py) => {
      const dx = Math.max(x + r - px, px - (x + w - r), 0);
      const dy = Math.max(y + r - py, py - (y + h - r), 0);
      return Math.hypot(dx, dy) <= r;
    });
  return [...corner(y), [color, x, y + r, w, h - r * 2], ...corner(y + h - r)];
}

export function oval(cx: number, cy: number, rx: number, ry: number, color: string): Rect[] {
  return fill([cx - rx, cy - ry, cx + rx, cy + ry], color, (x, y) => Math.hypot((x - cx) / rx, (y - cy) / ry) <= 1);
}

/** 꼭짓점을 이은 볼록한 다각형. 꼭짓점은 화면에서 시계 방향으로 적는다. */
export function polygon(points: Point[], color: string): Rect[] {
  const xs = points.map(([x]) => x);
  const ys = points.map(([, y]) => y);
  return fill([Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)], color, (x, y) =>
    points.every(([ax, ay], i) => {
      const [bx, by] = points[(i + 1) % points.length];
      return (bx - ax) * (y - ay) >= (by - ay) * (x - ax);
    }),
  );
}

/** 고리 모양 눈. lid는 가운데 기준 눈꺼풀 높이와 기울기이고, 그 위쪽은 가려진다. */
export function ring(cx: number, cy: number, rx: number, ry: number, color: string, lid?: [height: number, slope: number]): Rect[] {
  const width = 0.9;
  return fill([cx - rx, cy - ry, cx + rx, cy + ry], color, (x, y) => {
    const [dx, dy] = [x - cx, y - cy];
    const below = lid ? dy - lid[0] - lid[1] * dx : Infinity;
    const edge = Math.hypot(dx / (rx - width), dy / (ry - width)) >= 1;
    return Math.hypot(dx / rx, dy / ry) <= 1 && below >= 0 && (edge || below < width);
  });
}

// 아래는 중심에서의 거리로 정의한 도형들이다. 겹치면 살이 이어지듯 부드럽게 합쳐진다.
type Shape = { distance: (x: number, y: number) => number; blend: number };

export function blob(cx: number, cy: number, rx: number, ry: number, blend = 4): Shape {
  return { blend, distance: (x, y) => (Math.hypot((x - cx) / rx, (y - cy) / ry) - 1) * Math.min(rx, ry) };
}

/** 점들을 부드럽게 지나는, 굵기가 from에서 to로 변하는 선 */
export function limb(points: Point[], from: number, to = from, blend = 2.5): Shape {
  const at = (i: number) => points[Math.max(0, Math.min(points.length - 1, i))];
  const path = points.slice(1).flatMap((_, i) =>
    Array.from({ length: 9 }, (_, k): Point => {
      const t = k / 8;
      const curve = (a: 0 | 1) => {
        const [p0, p1, p2, p3] = [at(i - 1)[a], at(i)[a], at(i + 1)[a], at(i + 2)[a]];
        return 0.5 * (2 * p1 + (p2 - p0) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t * t + (3 * p1 - p0 - 3 * p2 + p3) * t ** 3);
      };
      return [curve(0), curve(1)];
    }),
  );
  return {
    blend,
    distance: (x, y) =>
      Math.min(
        ...path.slice(1).map((b, i) => {
          const a = path[i];
          const [dx, dy] = [b[0] - a[0], b[1] - a[1]];
          const t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (y - a[1]) * dy) / (dx * dx + dy * dy || 1)));
          const radius = from + ((to - from) * (i + t)) / (path.length - 1);
          return Math.hypot(x - a[0] - dx * t, y - a[1] - dy * t) - radius;
        }),
      ),
  };
}

/** 겹친 도형을 하나의 매끈한 실루엣으로 찍는다. */
export function silhouette(shapes: Shape[], color: string, box: [number, number, number, number]): Rect[] {
  return fill(box, color, (x, y) => {
    let d = Infinity;
    for (const { distance, blend } of shapes) {
      const e = distance(x, y);
      const h = Math.max(blend - Math.abs(d - e), 0) / blend;
      d = (d === Infinity ? e : Math.min(d, e)) - (h * h * blend) / 4;
    }
    return d <= 0;
  });
}
