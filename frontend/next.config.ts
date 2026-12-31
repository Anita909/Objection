import type { NextConfig } from "next";

// 배포할 때(render.yaml)는 서버 없이 열리는 파일로 만든다. 이 방식은 cacheComponents를 지원하지 않는다.
const forStaticSite = process.env.STATIC_EXPORT === "true";

const nextConfig: NextConfig = {
  /* config options here */
  // 개발 모드로 시연해도 화면에 개발 표시가 뜨거나 안내 파일이 생기지 않게 한다.
  devIndicators: false,
  agentRules: false,
  output: forStaticSite ? "export" : undefined,
  cacheComponents: !forStaticSite,
  partialPrefetching: !forStaticSite,
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
