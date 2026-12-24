import { defineConfig } from "vite";

// Relative addresses, so the built site works from any folder, such as /track-versioning/ on GitHub Pages.
export default defineConfig({ base: "./", worker: { format: "es" }, build: { outDir: "../site-dist", emptyOutDir: true } });
