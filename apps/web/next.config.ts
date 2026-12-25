import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // apps/api ships TS source directly (no build step in dev); Next needs to
  // transpile the workspace packages themselves rather than expect
  // a prebuilt dist/.
  transpilePackages: ["@opslens/alert-rules", "@opslens/shared-types"],
  // The floating dev-tools badge overlaps the bottom-left of every page in
  // local screenshots and demos; build errors still surface as an overlay.
  devIndicators: false,
};

export default nextConfig;
