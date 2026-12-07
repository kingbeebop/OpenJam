import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Lean, self-contained output for the production Docker image.
  output: "standalone",
  // Every page in this app renders from live data fetched client-side
  // against the Go API — there's no static content to benefit from
  // Next's experimental caching/prerendering model, and it otherwise
  // forces every dynamic hook (useParams, useSearchParams) behind a
  // Suspense boundary. Stick with classic rendering.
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
