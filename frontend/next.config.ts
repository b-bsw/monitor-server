import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  output: "standalone",
  // Bypass unversioned Webpack chunks cached by older development workers.
  ...(process.env.NODE_ENV === "development" && { deploymentId: "dev-no-sw" }),
  redirects: async () => [
    { source: "/setting", destination: "/settings", permanent: false },
  ],
  rewrites: async () => [
    {
      source: "/ws",
      destination: `${process.env.BACKEND_URL ?? "http://localhost:8000"}/ws`,
    },
    {
      source: "/auth/:path*",
      destination: `${process.env.BACKEND_URL ?? "http://localhost:8000"}/auth/:path*`,
    },
    {
      source: "/api/:path*",
      destination: `${process.env.BACKEND_URL ?? "http://localhost:8000"}/api/:path*`,
    },
    {
      source: "/ping",
      destination: `${process.env.BACKEND_URL ?? "http://localhost:8000"}/ping`,
    },
    {
      source: "/passkey/:path*",
      destination: `${process.env.BACKEND_URL ?? "http://localhost:8000"}/passkey/:path*`,
    },
  ],
  allowedDevOrigins: [
    `${process.env.NEXT_PUBLIC_API_URL ?? "localhost"}`,
    "127.0.0.1",
  ],
  headers: async () => [
    {
      source: "/sw.js",
      headers: [
        { key: "Cache-Control", value: "no-cache, no-store, must-revalidate" },
      ],
    },
    {
      source: "/:path*",
      headers: [
        { key: "X-Content-Type-Options", value: "nosniff" },
        { key: "X-Frame-Options", value: "DENY" },
        { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
        {
          key: "Permissions-Policy",
          value: "camera=(), microphone=(), geolocation=()",
        },
      ],
    },
  ],
};

export default nextConfig;
