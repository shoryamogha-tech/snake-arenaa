import { fileURLToPath } from "node:url";
import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

const path = (p: string) => fileURLToPath(new URL(p, import.meta.url));

/** Static, offline build for CrazyGames, Poki and the Android app: npm run build:portal */
export default defineConfig({
  root: path("./portal"),
  base: "./",
  publicDir: path("./public"),
  envDir: path("./portal"), // never pick up server settings from the website's .env
  plugins: [tailwindcss(), react()],
  define: { "import.meta.env.VITE_PORTAL": JSON.stringify("1"), "import.meta.env.VITE_MULTIPLAYER_URL": JSON.stringify("") },
  resolve: {
    alias: [
      { find: "@/lib/ranked.functions", replacement: path("./portal/stubs/ranked.ts") },
      { find: "@/lib/customRoom.functions", replacement: path("./portal/stubs/customRoom.ts") },
      { find: "@tanstack/react-start", replacement: path("./portal/stubs/start.ts") },
      { find: "@", replacement: path("./src") },
    ],
  },
  build: { outDir: path("./dist-portal"), emptyOutDir: true },
});
