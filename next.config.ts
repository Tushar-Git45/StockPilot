import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  reactStrictMode: true,
  outputFileTracingIncludes: {
    "/": ["./data/output/dashboard_data.json"],
    "/api/dashboard": ["./data/output/dashboard_data.json"],
    "/api/download": ["./data/output/**/*", "./data/templates/**/*"],
  },
};

export default nextConfig;
