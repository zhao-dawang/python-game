import { createReadStream, existsSync, statSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig, normalizePath, type Plugin } from "vite";
import { viteStaticCopy } from "vite-plugin-static-copy";

const __dirname = dirname(fileURLToPath(import.meta.url));
const pyodideDir = join(__dirname, "node_modules", "pyodide");

function devPyodideStaticPlugin(): Plugin {
  return {
    name: "dev-pyodide-static",
    configureServer(server) {
      server.middlewares.use("/pyodide", (req, res, next) => {
        const cleanUrl = (req.url || "/").split("?")[0].replace(/^\/+/, "");
        if (!cleanUrl || cleanUrl.includes("..")) return next();
        const filePath = join(pyodideDir, cleanUrl);
        if (!existsSync(filePath) || !statSync(filePath).isFile()) return next();
        if (filePath.endsWith(".wasm")) res.setHeader("Content-Type", "application/wasm");
        else if (filePath.endsWith(".js") || filePath.endsWith(".mjs")) {
          res.setHeader("Content-Type", "application/javascript; charset=utf-8");
        } else if (filePath.endsWith(".json")) {
          res.setHeader("Content-Type", "application/json; charset=utf-8");
        } else if (filePath.endsWith(".zip")) {
          res.setHeader("Content-Type", "application/zip");
        }
        createReadStream(filePath).pipe(res);
      });
    },
  };
}

export default defineConfig({
  base: "/python-game/",
  plugins: [
    react(),
    tailwindcss(),
    devPyodideStaticPlugin(),
    viteStaticCopy({
      targets: [
        {
          src: `${normalizePath(pyodideDir)}/*.{wasm,js,mjs,zip,json}`,
          dest: "pyodide",
        },
      ],
    }),
  ],
  optimizeDeps: {
    exclude: ["pyodide"],
  },
  worker: {
    format: "es",
  },
  server: {
    port: 5173,
    fs: {
      allow: [".."],
    },
    proxy: {
      "/api": {
        target: "http://127.0.0.1:7860",
        changeOrigin: true,
      },
    },
  },
});
