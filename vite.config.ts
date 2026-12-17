import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { defineConfig, loadEnv } from "vite";
import react from "@vitejs/plugin-react";

function git(...args: string[]) {
  try {
    return execFileSync("git", args, {
      encoding: "utf8",
      stdio: ["ignore", "pipe", "ignore"],
    }).trim();
  } catch {
    return "";
  }
}

const releaseTagPattern = /^v?((?:0|[1-9]\d*)\.(?:0|[1-9]\d*)\.(?:0|[1-9]\d*)(?:-[0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*)?)(?:\+([0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*))?$/;

function appVersion(description: string, baseVersion: string, revision: string, count: string) {
  const distance = description.match(/^(.*)-(\d+)-g([a-f0-9]+)$/);
  const release = (distance?.[1] ?? description).match(releaseTagPattern);
  if (release && (!distance || distance[2] === "0")) {
    return (distance?.[1] ?? description).replace(/^v/, "");
  }

  const base = release?.[1] ?? baseVersion.split("+")[0] ?? baseVersion;
  const steps = distance?.[2] ?? count;
  const sha = distance?.[3] ?? revision;
  return steps && sha ? `${base}-${steps}-g${sha}` : baseVersion;
}

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), "");
  const description = env["VITE_GIT_VERSION"] ||
    git("describe", "--tags", "--long", "--match", "v[0-9]*", "--always");
  const version = appVersion(
    description,
    env["VITE_APP_VERSION"] || process.env["npm_package_version"] || "0.1.0",
    env["VITE_GIT_SHA"] || git("rev-parse", "--short", "HEAD"),
    env["VITE_GIT_COUNT"] || git("rev-list", "--count", "HEAD"),
  );
  const port = Number.parseInt(env["FRONTEND_PORT"] || "3000", 10);
  const allowedHosts = (env["VITE_ALLOWED_HOSTS"] || "localhost")
    .split(",")
    .map((host) => host.trim())
    .filter(Boolean);
  const proxy = {
    "/api": { target: env["VITE_API_TARGET"] || "http://localhost:5000", changeOrigin: true, ws: true },
  };
  return {
    plugins: [react()],
    define: {
      __APP_VERSION__: JSON.stringify(version),
    },
    resolve: { alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) } },
    server: { port, allowedHosts, proxy },
    preview: { port, allowedHosts, proxy },
  };
});
