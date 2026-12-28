import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  /* config options here */
  cacheComponents: true,
  partialPrefetching: true,
  images: {
    // SPEC013 / D7: only the public image hosts the site shows (video thumbnails, GitHub social cards, catalog icons).
    remotePatterns: [
      { protocol: "https", hostname: "i.ytimg.com", pathname: "/vi/**" },
      { protocol: "https", hostname: "opengraph.githubassets.com", pathname: "/**" },
      { protocol: "https", hostname: "raw.githubusercontent.com", pathname: "/**" },
    ],
  },
  async redirects() {
    // SPEC020 / RF8: old panel routes. Temporary (307), because browsers remember permanent ones. The request
    // query is added to the destination, and the destination's own parameters win.
    const moved = (source: string, destination: string) => ({ source, destination, permanent: false });
    return [
      // SPEC014 / D2: the public status page is gone; its old URL moves permanently (308) to the panel.
      { source: "/estado", destination: "/admin", permanent: true },
      // A known state travels with the rest of the query; without one (or with an unknown one) it is "pending".
      { ...moved("/admin/candidatos", "/admin/repos"), has: [{ type: "query" as const, key: "estado", value: "pending|approved|ignored" }] },
      moved("/admin/candidatos", "/admin/repos?estado=pending"),
      moved("/admin/categorias", "/admin/ajustes/categorias"),
      moved("/admin/descubrimiento", "/admin/ajustes/descubrimiento"),
      moved("/admin/alertas", "/admin/ajustes/alertas"),
      moved("/admin/ranking", "/admin/ajustes/ranking"),
      moved("/admin/busqueda", "/admin/ajustes/busqueda"),
      moved("/admin/historial", "/admin/actividad"),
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
