import { NextResponse } from "next/server";
import fs from "fs/promises";
import path from "path";
import { getDataDir } from "../../../utils/serverConfig";

function sanitizeRoomId(roomId: string): string {
  const cleaned = (roomId || "メインルーム").replace(/[\\/:*?"<>|]/g, "_").trim();
  return cleaned || "メインルーム";
}

async function ensureDirs(dataDir: string) {
  const archiveDir = path.join(dataDir, "archives");
  await fs.mkdir(dataDir, { recursive: true }).catch(() => {});
  await fs.mkdir(archiveDir, { recursive: true }).catch(() => {});
  return { dataDir, archiveDir };
}

function getMonthKey(msg: any): string {
  if (typeof msg?.date === "string") {
    const match = msg.date.match(/^(\d{4})[\/-](\d{1,2})/);
    if (match) {
      return `${match[1]}-${match[2].padStart(2, "0")}`;
    }
  }
  const numId = Number(msg?.id);
  if (!Number.isNaN(numId) && numId > 1000000000000) {
    const d = new Date(numId);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
  }
  return "unknown";
}

async function archiveOldMessages(
  archiveDir: string,
  safeRoomId: string,
  messages: any[]
): Promise<any[]> {
  const KEEP_RECENT_COUNT = 300;
  if (messages.length <= KEEP_RECENT_COUNT) {
    return messages;
  }

  const now = new Date();
  const currentMonthKey = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;

  const cutoffIndex = messages.length - KEEP_RECENT_COUNT;
  const candidateOld = messages.slice(0, cutoffIndex);
  const protectedRecent = messages.slice(cutoffIndex);

  const toArchiveByMonth = new Map<string, any[]>();
  const remainingInMain: any[] = [];

  for (const msg of candidateOld) {
    const monthKey = getMonthKey(msg);
    if (monthKey === currentMonthKey || monthKey === "unknown") {
      remainingInMain.push(msg);
    } else {
      if (!toArchiveByMonth.has(monthKey)) {
        toArchiveByMonth.set(monthKey, []);
      }
      toArchiveByMonth.get(monthKey)!.push(msg);
    }
  }

  if (toArchiveByMonth.size === 0) {
    return messages;
  }

  for (const [monthKey, msgsToAdd] of toArchiveByMonth.entries()) {
    const archivePath = path.join(archiveDir, `${safeRoomId}_${monthKey}.json`);
    let existingArchived: any[] = [];
    try {
      const raw = await fs.readFile(archivePath, "utf-8");
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        existingArchived = parsed;
      }
    } catch {}

    const existingIds = new Set(existingArchived.map((m) => String(m.id)));
    const uniqueNew = msgsToAdd.filter((m) => !existingIds.has(String(m.id)));

    if (uniqueNew.length > 0) {
      const mergedArchive = [...existingArchived, ...uniqueNew];
      await fs.writeFile(archivePath, JSON.stringify(mergedArchive, null, 2), "utf-8");
    }
  }

  return [...remainingInMain, ...protectedRecent];
}

export async function GET(req: Request) {
  const baseDir = await getDataDir();
  const { dataDir, archiveDir } = await ensureDirs(baseDir);

  const { searchParams } = new URL(req.url);

  // 部屋一覧の取得
  if (searchParams.get("type") === "rooms") {
    const roomsPath = path.join(dataDir, "rooms.json");
    try {
      const raw = await fs.readFile(roomsPath, "utf-8");
      const parsed = JSON.parse(raw);
      return NextResponse.json({
        active: Array.isArray(parsed.active) && parsed.active.length > 0 ? parsed.active : ["メインルーム"],
        archived: Array.isArray(parsed.archived) ? parsed.archived : [],
      });
    } catch {
      return NextResponse.json({ active: ["メインルーム"], archived: [] });
    }
  }

  const roomId = searchParams.get("roomId") || "メインルーム";
  const safeRoomId = sanitizeRoomId(roomId);
  const fetchAll = searchParams.get("all") === "true";
  const filePath = path.join(dataDir, `${safeRoomId}.json`);

  try {
    const data = await fs.readFile(filePath, "utf-8");
    const allMessages = JSON.parse(data);

    if (!Array.isArray(allMessages)) {
      return NextResponse.json([]);
    }

    if (fetchAll) {
      let archivedAll: any[] = [];
      try {
        const files = await fs.readdir(archiveDir);
        const roomArchives = files
          .filter((f) => f.startsWith(`${safeRoomId}_`) && f.endsWith(".json"))
          .sort();
        for (const f of roomArchives) {
          const raw = await fs.readFile(path.join(archiveDir, f), "utf-8");
          const parsed = JSON.parse(raw);
          if (Array.isArray(parsed)) {
            archivedAll = archivedAll.concat(parsed);
          }
        }
      } catch {}
      return NextResponse.json([...archivedAll, ...allMessages]);
    }

    return NextResponse.json(allMessages.slice(-100));
  } catch {
    return NextResponse.json([]);
  }
}

export async function POST(req: Request) {
  const baseDir = await getDataDir();
  const { dataDir, archiveDir } = await ensureDirs(baseDir);

  try {
    const body = await req.json();

    // 部屋一覧の保存
    if (body.type === "rooms" && body.rooms) {
      const roomsPath = path.join(dataDir, "rooms.json");
      await fs.writeFile(
        roomsPath,
        JSON.stringify(
          {
            active: Array.isArray(body.rooms.active) ? body.rooms.active : ["メインルーム"],
            archived: Array.isArray(body.rooms.archived) ? body.rooms.archived : [],
          },
          null,
          2
        ),
        "utf-8"
      );
      return NextResponse.json({ success: true });
    }

    const { messages: clientMessages, roomId = "メインルーム" } = body;
    const safeRoomId = sanitizeRoomId(roomId);
    const filePath = path.join(dataDir, `${safeRoomId}.json`);

    if (!Array.isArray(clientMessages) || clientMessages.length === 0) {
      await fs.writeFile(filePath, JSON.stringify([], null, 2), "utf-8");
      return NextResponse.json({ success: true });
    }

    let existingMessages: any[] = [];
    try {
      const data = await fs.readFile(filePath, "utf-8");
      const parsed = JSON.parse(data);
      if (Array.isArray(parsed)) {
        existingMessages = parsed;
      }
    } catch {}

    let mergedMessages: any[];
    if (existingMessages.length === 0) {
      mergedMessages = clientMessages;
    } else {
      const firstClientMsgId = String(clientMessages[0].id);
      const splitIndex = existingMessages.findIndex(
        (m) => String(m.id) === firstClientMsgId
      );

      if (splitIndex !== -1) {
        const olderHistory = existingMessages.slice(0, splitIndex);
        mergedMessages = [...olderHistory, ...clientMessages];
      } else {
        // サーバー側の自動保存（autoSaveBotResponseToServer）が別IDで先行保存した直後の重複連結を防止
        const filteredClient = clientMessages.filter((cm: any) => {
          const cmText = String(cm.text || cm.content || "").trim();
          const cmTime = Number(cm.id) || 0;
          const isDuplicate = existingMessages.slice(-4).some((em: any) => {
            const emText = String(em.text || em.content || "").trim();
            const emTime = Number(em.id) || 0;
            return (
              em.sender === cm.sender &&
              emText === cmText &&
              Math.abs(cmTime - emTime) < 60000
            );
          });
          return !isDuplicate;
        });
        mergedMessages = [...existingMessages, ...filteredClient];
      }
    }

    const finalMessagesToSave = await archiveOldMessages(archiveDir, safeRoomId, mergedMessages);
    await fs.writeFile(filePath, JSON.stringify(finalMessagesToSave, null, 2), "utf-8");
    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("履歴保存失敗:", error);
    return NextResponse.json({ error: "保存失敗" }, { status: 500 });
  }
}

export async function DELETE(req: Request) {
  const dataDir = await getDataDir();
  const { searchParams } = new URL(req.url);
  const roomId = searchParams.get("roomId");
  if (!roomId) return NextResponse.json({ error: "部屋が指定されていません" }, { status: 400 });

  const safeRoomId = sanitizeRoomId(roomId);
  const filePath = path.join(dataDir, `${safeRoomId}.json`);
  try {
    await fs.unlink(filePath);
    return NextResponse.json({ success: true });
  } catch {
    return NextResponse.json({ success: true });
  }
}

export async function PUT(req: Request) {
  const dataDir = await getDataDir();
  try {
    const { oldRoomId, newRoomId } = await req.json();
    const oldPath = path.join(dataDir, `${sanitizeRoomId(oldRoomId)}.json`);
    const newPath = path.join(dataDir, `${sanitizeRoomId(newRoomId)}.json`);
    await fs.rename(oldPath, newPath);
    return NextResponse.json({ success: true });
  } catch {
    return NextResponse.json({ success: true });
  }
}