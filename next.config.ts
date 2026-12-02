import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  /* config options here */
  cacheComponents: true,
  // hides the Next.js dev-mode badge (the round "N" in the bottom-left corner)
  devIndicators: false,
  partialPrefetching: true,
  // old bookmarks of the renamed page
  async redirects() {
    return [{ source: "/start-inspection", destination: "/check-out", permanent: true }];
  },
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
