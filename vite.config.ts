import { defineConfig } from "vite";

export default defineConfig({
  build: {
    target: "es2022",
    sourcemap: true,
    // Avoid the old /assets/ URLs where fallback HTML could be cached for a year.
    assetsDir: "static",
  },
  server: {
    port: 5173,
    allowedHosts: ["uce-evidence.edyoungprojects.com"],
  },
});
