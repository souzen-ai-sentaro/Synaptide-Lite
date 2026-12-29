import { NextResponse } from "next/server";
import fs from "fs/promises";
import path from "path";
import { getDataDir, getServerConfig, isProEdition } from "@/utils/serverConfig";

export async function GET() {
  const cfg = await getServerConfig();
  if (!isProEdition(cfg)) {
    return NextResponse.json({ content: "", length: 0, hasNote: false });
  }

  try {
    const dataDir = await getDataDir();
    const notebookFile = path.join(dataDir, "partner_notebook.txt");
    const content = await fs.readFile(notebookFile, "utf-8").catch(() => "");
    const trimmed = content.trim();
    return NextResponse.json({
      content: trimmed,
      length: trimmed.length,
      hasNote: trimmed.length > 0,
    });
  } catch {
    return NextResponse.json({ content: "", length: 0, hasNote: false });
  }
}

export async function PUT(req: Request) {
  const cfg = await getServerConfig();
  if (!isProEdition(cfg)) {
    return NextResponse.json({ error: "Pro edition required" }, { status: 403 });
  }

  try {
    const dataDir = await getDataDir();
    const notebookFile = path.join(dataDir, "partner_notebook.txt");
    const { content } = await req.json();
    const clean = typeof content === "string" ? content.trim().slice(0, 350) : "";
    await fs.writeFile(notebookFile, clean, "utf-8");
    return NextResponse.json({
      success: true,
      content: clean,
      length: clean.length,
      hasNote: clean.length > 0,
    });
  } catch (e) {
    console.error("自由帳の保存エラー:", e);
    return NextResponse.json({ error: "保存失敗" }, { status: 500 });
  }
}