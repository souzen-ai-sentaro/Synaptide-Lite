import { NextResponse } from "next/server";
import os from "os";
import { execFile } from "child_process";

function isTailscaleIp(ip: string): boolean {
  const parts = ip.split(".").map(Number);
  return parts.length === 4 && parts[0] === 100 && parts[1] >= 64 && parts[1] <= 127;
}

function isPrivateLanIp(ip: string): boolean {
  const parts = ip.split(".").map(Number);
  if (parts.length !== 4) return false;
  if (parts[0] === 192 && parts[1] === 168) return true;
  if (parts[0] === 10) return true;
  if (parts[0] === 172 && parts[1] >= 16 && parts[1] <= 31) return true;
  return false;
}

function getTailscaleDnsName(): Promise<string | null> {
  return new Promise((resolve) => {
    execFile("tailscale", ["status", "--json"], { timeout: 1500, windowsHide: true }, (err, stdout) => {
      if (err || !stdout) return resolve(null);
      try {
        const parsed = JSON.parse(stdout);
        const dns = parsed?.Self?.DNSName;
        if (typeof dns === "string" && dns.trim()) {
          resolve(dns.trim().replace(/\.$/, ""));
        } else {
          resolve(null);
        }
      } catch {
        resolve(null);
      }
    });
  });
}

export async function GET(req: Request) {
  const hostHeader = req.headers.get("host") || "";
  const portMatch = hostHeader.match(/:(\d+)$/);
  const port = portMatch ? Number(portMatch[1]) : 3000;

  const interfaces = os.networkInterfaces();
  const lanIps: string[] = [];
  const tailscaleIps: string[] = [];

  for (const [name, addrs] of Object.entries(interfaces)) {
    if (!addrs) continue;
    for (const addr of addrs) {
      const isV4 = String(addr.family) === "IPv4" || Number(addr.family) === 4;
      if (!isV4 || addr.internal) continue;

      const isApipa = addr.address.startsWith("169.254.");
      if (isTailscaleIp(addr.address) || (name.toLowerCase().includes("tailscale") && !isApipa)) {
        if (!tailscaleIps.includes(addr.address)) tailscaleIps.push(addr.address);
      } else if (isPrivateLanIp(addr.address)) {
        if (!lanIps.includes(addr.address)) lanIps.push(addr.address);
      }
    }
  }

  const tsDns = await getTailscaleDnsName();
  const lanUrls = lanIps.map((ip) => `http://${ip}:${port}`);
  const tailscaleUrls = tailscaleIps.map((ip) => `http://${ip}:${port}`);
  if (tsDns) {
    tailscaleUrls.push(`http://${tsDns}:${port}`);
  }

  return NextResponse.json({
    port,
    lanUrls,
    tailscaleUrls,
  });
}