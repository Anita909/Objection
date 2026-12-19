// 백엔드(FastAPI) 호출 모음. 주소는 frontend/.env.local 의 NEXT_PUBLIC_API_URL 로 바꿀 수 있어요.
export const API_URL =
  process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:8000";

export type Source = { title: string; publisher: string; url: string; summary: string };

export type AnalysisResult = {
  claim: string;
  analysis: { core_claim: string; premises: string[]; scope: string; assumptions: string[] };
  counterarguments: { title: string; description: string }[];
  sources: Source[];
  logic_check: { verdict: string; weaknesses: string[]; limitations: string[] };
};

export async function healthCheck(): Promise<{ status: string }> {
  const res = await fetch(`${API_URL}/health`);
  if (!res.ok) throw new Error(`health check failed: ${res.status}`);
  return res.json();
}

export async function analyzeClaim(claim: string): Promise<AnalysisResult> {
  const res = await fetch(`${API_URL}/analyze`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ claim }),
  });
  if (!res.ok) throw new Error(`analyze failed: ${res.status}`);
  return res.json();
}

const STORAGE_KEY = "objection:lastResult";

export function saveResult(result: AnalysisResult) {
  sessionStorage.setItem(STORAGE_KEY, JSON.stringify(result));
}

export function loadResult(): AnalysisResult | null {
  const raw = sessionStorage.getItem(STORAGE_KEY);
  return raw ? (JSON.parse(raw) as AnalysisResult) : null;
}
