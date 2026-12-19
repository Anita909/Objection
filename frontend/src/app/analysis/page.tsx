"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { AnalysisResult, loadResult } from "@/lib/api";

// Analysis: 주장·전제, 반론, 근거·출처, 논리 검증
export default function AnalysisPage() {
  const [result, setResult] = useState<AnalysisResult | null>(null);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setResult(loadResult());
    setLoaded(true);
  }, []);

  if (!loaded) return null;
  if (!result) {
    return (
      <p>
        아직 분석 결과가 없어요. <Link href="/input" className="underline">주장 입력하기</Link>
      </p>
    );
  }

  return (
    <section className="space-y-6">
      <div className="rounded bg-gray-100 p-4">
        <p className="text-xs text-gray-500">분석 중인 주장</p>
        <p className="font-semibold">{result.claim}</p>
      </div>

      <Block title="주장 분석">
        <p>핵심 주장: {result.analysis.core_claim}</p>
        <p>범위: {result.analysis.scope}</p>
        <List label="전제" items={result.analysis.premises} />
        <List label="가정" items={result.analysis.assumptions} />
      </Block>

      <Block title="주요 반대 논거">
        {result.counterarguments.map((c) => (
          <div key={c.title} className="rounded border p-3">
            <p className="font-medium">{c.title}</p>
            <p className="text-sm text-gray-600">{c.description}</p>
          </div>
        ))}
      </Block>

      <Block title="근거 및 출처">
        {result.sources.map((s) => (
          <div key={s.url} className="rounded border p-3 text-sm">
            <p className="font-medium">{s.title}</p>
            <p className="text-gray-500">{s.publisher}</p>
            <p>{s.summary}</p>
            <a href={s.url} className="text-blue-600 underline" target="_blank" rel="noreferrer">
              {s.url}
            </a>
          </div>
        ))}
      </Block>

      <Block title="논리 검증">
        <p>{result.logic_check.verdict}</p>
        <List label="약점" items={result.logic_check.weaknesses} />
        <List label="근거의 한계" items={result.logic_check.limitations} />
      </Block>

      <Link href="/debate" className="inline-block rounded bg-black px-5 py-3 text-white">
        AI와 토론하기
      </Link>
    </section>
  );
}

function Block({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="space-y-2">
      <h2 className="text-lg font-bold">{title}</h2>
      {children}
    </div>
  );
}

function List({ label, items }: { label: string; items: string[] }) {
  return (
    <div>
      <p className="text-sm text-gray-500">{label}</p>
      <ul className="list-disc pl-5">
        {items.map((i) => (
          <li key={i}>{i}</li>
        ))}
      </ul>
    </div>
  );
}
