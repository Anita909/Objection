import type { Metadata } from "next";
import Link from "next/link";
import "./globals.css";

export const metadata: Metadata = {
  title: "이의있음 - Objection!",
  description: "AI 반대의견 생성기",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="ko" className="h-full antialiased">
      <body className="min-h-full flex flex-col bg-white text-gray-900">
        <header className="border-b px-6 py-4 flex items-center gap-6">
          <Link href="/" className="font-bold text-lg">
            이의있음
          </Link>
          <nav className="flex gap-4 text-sm text-gray-600">
            <Link href="/input">새 분석</Link>
            <Link href="/analysis">분석 결과</Link>
            <Link href="/debate">토론</Link>
          </nav>
        </header>
        <main className="flex-1 w-full max-w-3xl mx-auto px-6 py-8">
          {children}
        </main>
      </body>
    </html>
  );
}
