import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // O painel é 100% dinâmico (dados mudam a cada sincronização),
  // então não usamos o cache de componentes do Next 16.
  cacheComponents: false,
  serverExternalPackages: ["pg"],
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
