import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Inference results are returned as data: URLs and rendered with <img>,
  // so no remote image domains need to be allowed here.
  poweredByHeader: false,
};

export default nextConfig;
