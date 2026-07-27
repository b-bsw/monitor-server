import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  rewrites: async () => [
    {
      source: "/auth/:path*",
      destination: `${process.env.BACKEND_URL ?? "http://localhost:8080"}/auth/:path*`,
    },
    {
      source: "/api/:path*",
      destination: `${process.env.BACKEND_URL ?? "http://localhost:8080"}/api/:path*`,
    },
    {
      source: "/ping",
      destination: `${process.env.BACKEND_URL ?? "http://localhost:8080"}/ping`,
    },
    {
      source: "/passkey/:path*",
      destination: `${process.env.BACKEND_URL ?? "http://localhost:8080"}/passkey/:path*`,
    },
  ],
  allowedDevOrigins: ['*.*.*.*'],
};

export default nextConfig;
