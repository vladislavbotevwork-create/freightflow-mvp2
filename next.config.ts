import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Load documents (PDF/photos) up to 25 MB go through a server action; matches the storage bucket limit.
  experimental: { serverActions: { bodySizeLimit: "26mb" } },
  poweredByHeader: false,
  async headers() {
    return [{
      source: "/:path*",
      headers: [
        { key: "X-Frame-Options", value: "DENY" },
        { key: "X-Content-Type-Options", value: "nosniff" },
        { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
        { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
      ],
    }];
  },
};

export default nextConfig;
