"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { healthCheck } from "@/lib/api";

// Main / Dashboard: 서비스 소개, 새 분석 시작, 최근 분석(추후)
export default function MainPage() {
  const [backend, setBackend] = useState("확인 중...");

  useEffect(() => {
    healthCheck()
      .then((r) => setBackend(r.status === "ok" ? "연결됨" : r.status))
      .catch(() => setBackend("연결 안 됨"));
  }, []);

  return (
    <section className="space-y-6">
      <h1 className="text-3xl font-bold">이의있음</h1>
      <p className="text-gray-600">
        내 주장을 입력하면 AI Agent가 반대 논거와 근거를 찾고 논리를 검증해 드려요.
      </p>
      <Link
        href="/input"
        className="inline-block rounded bg-black px-5 py-3 text-white"
      >
        새 분석 시작
      </Link>
      <div className="rounded border p-4 text-sm text-gray-500">
        최근 분석 (추후 구현)
      </div>
      <p className="text-xs text-gray-400">백엔드 상태: {backend}</p>
    </section>
  );
}
