import { defineConfig } from "vite";

export default defineConfig({
  build: { outDir: "dist", target: "es2022" },
  server: { port: 5183, strictPort: true },
  preview: { port: 5183, strictPort: true },
});
