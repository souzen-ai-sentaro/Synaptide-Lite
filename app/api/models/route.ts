import { NextResponse } from "next/server";
import fs from "fs/promises";
import path from "path";

export async function GET(req: Request) {
  let apiBase = "http://127.0.0.1:1234/v1";
  const { searchParams } = new URL(req.url);
  const overrideBase = searchParams.get("baseUrl")?.trim();
  if (overrideBase && /^https?:\/\//i.test(overrideBase)) {
    apiBase = overrideBase;
  } else {
    try {
      const cfgPath = path.join(process.cwd(), "config", "character_config.json");
      const raw = await fs.readFile(cfgPath, "utf-8");
      const cfg = JSON.parse(raw);
      if (cfg?.generation?.apiBaseUrl?.trim()) {
        apiBase = cfg.generation.apiBaseUrl.trim();
      }
    } catch {
      // デフォルト値を使用
    }
  }

  try {
    const res = await fetch(`${apiBase.replace(/\/+$/, "")}/models`, {
      signal: AbortSignal.timeout(3000),
      cache: "no-store",
    });
    if (!res.ok) {
      return NextResponse.json({ data: [] }, { status: 200 });
    }
    const data = await res.json();
    return NextResponse.json(data);
  } catch {
    return NextResponse.json({ data: [] }, { status: 200 });
  }
}