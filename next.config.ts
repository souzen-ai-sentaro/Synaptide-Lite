import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  allowedDevOrigins: ["localhost", "127.0.0.1", "192.168.*", "10.*", "100.*", "*.ts.net"],
  devIndicators: false,
};

export default nextConfig;