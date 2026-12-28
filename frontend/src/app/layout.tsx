import type { Metadata, Viewport } from "next";
import localFont from "next/font/local";
import "./globals.css";
import { TIME_KEY } from "./shared";

// 12px 격자 글꼴이라 12·18·24px로만 쓴다. 다른 크기에서는 도트가 뭉개진다.
const pixel = localFont({ src: "./fonts/MaruMinyaHangul.subset.woff2" });

export const metadata: Metadata = {
  title: "이의있음 - Objection!",
  description: "내 주장에 반대해 주는 반대냥",
};

export const viewport: Viewport = { viewportFit: "cover", themeColor: "#12182b" };

// 첫 페인트 전에 설정에서 고른 시간이나 사용자 시각으로 정해야 다른 시간대가 번쩍이지 않는다. ?time=dusk 처럼 미리 볼 수 있다.
// shortcut: 시각이 고정이라 계절별 일몰과 다르다, 실제 일몰이 필요해지면 위치 기반으로 바꾼다.
const setTime = `(() => {
  const asked = new URLSearchParams(location.search).get("time");
  const update = () => {
    let forced = asked;
    try { forced ??= localStorage.getItem(${JSON.stringify(TIME_KEY)}); } catch {}
    const h = new Date().getHours();
    document.documentElement.dataset.time = ["day", "dusk", "night"].includes(forced)
      ? forced
      : h >= 6 && h < 17 ? "day" : h >= 17 && h < 20 ? "dusk" : "night";
  };
  update();
  setInterval(update, 60000);
  addEventListener("storage", update);
})()`;

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html
      lang="ko"
      data-time="night"
      suppressHydrationWarning
      className={pixel.className}
    >
      <head>
        <script dangerouslySetInnerHTML={{ __html: setTime }} />
      </head>
      <body className="bg-ink text-cream">{children}</body>
    </html>
  );
}
