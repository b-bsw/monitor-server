import type { NextConfig } from "next";

// This project has no API rewrites and never loads the production service worker.
const config: NextConfig = {
  devIndicators: false,
  experimental: { externalDir: true },
};

export default config;
