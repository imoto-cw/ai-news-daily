import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";

// GitHub Pages のサブパス配信に合わせて base を設定
export default defineConfig({
  base: "/ai-news-daily/",
  plugins: [react(), tailwindcss()],
});
