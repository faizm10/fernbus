import type { NextConfig } from "next";
import path from "node:path";
import { fileURLToPath } from "node:url";

const nextConfig: NextConfig = {
  cacheComponents: true,
  partialPrefetching: true,
  outputFileTracingIncludes: {
    "/api/plan": ["./data/planner.sqlite", "./data/us/planner.sqlite"],
    "/api/running": ["./data/planner.sqlite", "./data/us/planner.sqlite"],
    "/api/timetable": ["./data/planner.sqlite", "./data/us/planner.sqlite"],
  },
  turbopack: {
    root: path.dirname(fileURLToPath(import.meta.url)),
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
