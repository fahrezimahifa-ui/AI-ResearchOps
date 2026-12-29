import type { NextConfig } from "next";

const isProd = process.env.NODE_ENV === "production";
const sameOriginApi = process.env.NEXT_PUBLIC_API_URL === "";
const internalApiProxy = process.env.INTERNAL_API_PROXY_URL;
const configuredApiUrl = (process.env.NEXT_PUBLIC_API_URL || "").trim();

function extractOrigin(raw: string): string | null {
  if (!raw) return null;
  try {
    return new URL(raw).origin;
  } catch {
    return null;
  }
}

const apiOrigin = extractOrigin(configuredApiUrl);
const connectOrigins = new Set<string>(["'self'"]);
if (!sameOriginApi) {
  connectOrigins.add("http://127.0.0.1:8002");
  connectOrigins.add("http://localhost:8002");
  if (apiOrigin) connectOrigins.add(apiOrigin);
  if (!isProd) {
    connectOrigins.add("ws://127.0.0.1:3002");
    connectOrigins.add("ws://localhost:3002");
  }
}

const connectSrc = `connect-src ${Array.from(connectOrigins).join(" ")}`;

const cspDirectives = [
  "default-src 'self'",
  isProd ? "script-src 'self' 'unsafe-inline'" : "script-src 'self' 'unsafe-inline' 'unsafe-eval'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob:",
  "font-src 'self' data:",
  connectSrc,
  "frame-ancestors 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "object-src 'none'",
  ...(sameOriginApi ? ["upgrade-insecure-requests"] : []),
];

const securityHeaders = [
  { key: "Content-Security-Policy", value: cspDirectives.join("; ") },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(), browsing-topics=()" },
  { key: "Cross-Origin-Opener-Policy", value: "same-origin" },
  { key: "Cross-Origin-Resource-Policy", value: "same-origin" },
];

const nextConfig: NextConfig = {
  reactStrictMode: true,
  output: "standalone",
  poweredByHeader: false,
  compress: true,
  images: { unoptimized: true },
  experimental: {
    optimizePackageImports: ["lucide-react"],
  },
  async headers() {
    return [
      {
        source: "/_next/static/(.*)",
        headers: [
          { key: "Cache-Control", value: "public, max-age=31536000, immutable" },
        ],
      },
      {
        source: "/(.*)",
        headers: securityHeaders,
      },
    ];
  },
  async rewrites() {
    if (!internalApiProxy) return [];
    const target = internalApiProxy.replace(/\/$/, "");
    return [
      {
        source: "/api/:path*",
        destination: `${target}/api/:path*`,
      },
    ];
  },
};

export default nextConfig;
