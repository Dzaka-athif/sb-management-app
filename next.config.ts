import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  /* config options here */
  cacheComponents: true,
  partialPrefetching: true,
  // The Rumah Sabilillah pages moved under /sb-management. Approved WhatsApp
  // templates have their button URLs fixed (/penyewa/{{1}}, /admin), and renters
  // already have those links in their chats, so keep the old paths working.
  async redirects() {
    return [
      { source: "/penyewa/:id", destination: "/sb-management/penyewa/:id", permanent: false },
      { source: "/admin", destination: "/sb-management/admin", permanent: false },
      { source: "/admin/:path*", destination: "/sb-management/admin/:path*", permanent: false },
      { source: "/sb-management-v2/gateway", destination: "/whatsapp", permanent: false },
      { source: "/sb-management/admin/whatsapp", destination: "/whatsapp", permanent: false },
      { source: "/sb-management-v2/:path*", destination: "/sb-management", permanent: false },
    ];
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
