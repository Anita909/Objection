// Debate: AI 반론, 사용자 답변, 재반박, 진행 상태 (선택 기능, 추후 구현)
export default function DebatePage() {
  return (
    <section className="space-y-4">
      <h1 className="text-2xl font-bold">AI와 토론하기</h1>
      <div className="rounded border p-4 text-sm text-gray-500">
        AI 반론 / 사용자 답변 / 재반박이 여기에 표시될 예정이에요.
      </div>
      <textarea className="w-full h-24 rounded border p-3" placeholder="내 답변 (추후 구현)" disabled />
    </section>
  );
}
