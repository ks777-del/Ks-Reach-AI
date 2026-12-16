import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // loaded from node_modules at runtime (they read Lua scripts / native deps from disk)
  serverExternalPackages: ["bullmq", "ioredis", "pg"],
};

export default nextConfig;
