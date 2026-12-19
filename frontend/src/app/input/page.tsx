"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { analyzeClaim, saveResult } from "@/lib/api";

const EXAMPLE = "대학생에게 노트북보다 태블릿이 더 효율적이다.";

// Input: 주장 입력창, 입력 예시, 분석 시작 버튼
export default function InputPage() {
  const router = useRouter();
  const [claim, setClaim] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit() {
    if (!claim.trim()) return;
    setLoading(true);
    setError(null);
    try {
      const result = await analyzeClaim(claim.trim());
      saveResult(result);
      router.push("/analysis");
    } catch (e) {
      setError(e instanceof Error ? e.message : "알 수 없는 오류");
    } finally {
      setLoading(false);
    }
  }

  return (
    <section className="space-y-4">
      <h1 className="text-2xl font-bold">검토할 주장 입력</h1>
      <textarea
        className="w-full h-40 rounded border p-3"
        placeholder={`예: ${EXAMPLE}`}
        value={claim}
        onChange={(e) => setClaim(e.target.value)}
      />
      <button
        type="button"
        className="text-sm text-gray-500 underline"
        onClick={() => setClaim(EXAMPLE)}
      >
        예시 넣기
      </button>
      <div>
        <button
          type="button"
          onClick={handleSubmit}
          disabled={loading || !claim.trim()}
          className="rounded bg-black px-5 py-3 text-white disabled:opacity-40"
        >
          {loading ? "분석 중..." : "분석 시작"}
        </button>
      </div>
      {error && <p className="text-sm text-red-600">오류: {error}</p>}
    </section>
  );
}
