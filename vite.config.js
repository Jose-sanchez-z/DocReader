import { defineConfig } from "vite";
import vue from "@vitejs/plugin-vue";
import { cpSync, mkdirSync } from "node:fs";

export default defineConfig({
  plugins: [
    vue(),
    {
      name: "pdf-local-resources",
      writeBundle() {
        mkdirSync("dist/pdf", { recursive: true });
        for (const dir of ["cmaps", "standard_fonts"])
          cpSync("node_modules/pdfjs-dist/" + dir, "dist/pdf/" + dir, {
            recursive: true,
          });
      },
    },
  ],
  build: { target: "es2022" },
});
