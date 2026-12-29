import { NextRequest, NextResponse } from "next/server";
import fs from "fs/promises";
import path from "path";
import { CONFIG_FILE_PATH, getServerConfig } from "../../../utils/serverConfig";

const CREDENTIALS_PATH = path.join(process.cwd(), "credentials.json");
const TOKEN_PATH = path.join(process.cwd(), "token.json");

async function checkFileExists(filePath: string): Promise<boolean> {
  try {
    await fs.access(filePath);
    return true;
  } catch {
    return false;
  }
}

export async function GET() {
  try {
    const config = await getServerConfig();
    const [hasCredentials, hasToken] = await Promise.all([
      checkFileExists(CREDENTIALS_PATH),
      checkFileExists(TOKEN_PATH),
    ]);

    return NextResponse.json(
      {
        ...config,
        _calendarStatus: {
          hasCredentials,
          hasToken,
        },
      },
      { status: 200 }
    );
  } catch (error) {
    console.error("Failed to read config:", error);
    return NextResponse.json(
      { error: "設定ファイルの読み込みに失敗しました。" },
      { status: 500 }
    );
  }
}

export async function POST(req: NextRequest) {
  try {
    const incoming = await req.json();
    const current = await getServerConfig();

    const merged = {
      edition: "lite",
      profile: { ...current.profile, ...(incoming.profile || {}) },
      generation: { ...current.generation, ...(incoming.generation || {}) },
      storage: { ...current.storage, ...(incoming.storage || {}) },
      memory: { ...current.memory, ...(incoming.memory || {}) },
      integrations: { ...current.integrations, ...(incoming.integrations || {}) },
    };

    // カレンダー認証JSONが新しく貼り付けられた場合のみ検証して書き出す（空欄なら既存ファイルを保護）
    const calFiles = incoming._calendarFiles;
    if (calFiles && typeof calFiles === "object") {
      if (typeof calFiles.credentialsJson === "string" && calFiles.credentialsJson.trim() !== "") {
        try {
          const parsedCred = JSON.parse(calFiles.credentialsJson.trim());
          if (!parsedCred.installed && !parsedCred.web) {
            return NextResponse.json(
              { error: "credentials.json の形式が正しくありません（installed または web キーが必要です）。" },
              { status: 400 }
            );
          }
          await fs.writeFile(CREDENTIALS_PATH, JSON.stringify(parsedCred, null, 2), "utf-8");
        } catch {
          return NextResponse.json(
            { error: "credentials.json のJSON構文が正しくありません。中身をすべてコピーして貼り付けてください。" },
            { status: 400 }
          );
        }
      }

      if (typeof calFiles.tokenJson === "string" && calFiles.tokenJson.trim() !== "") {
        try {
          const parsedToken = JSON.parse(calFiles.tokenJson.trim());
          await fs.writeFile(TOKEN_PATH, JSON.stringify(parsedToken, null, 2), "utf-8");
        } catch {
          return NextResponse.json(
            { error: "token.json のJSON構文が正しくありません。中身をすべてコピーして貼り付けてください。" },
            { status: 400 }
          );
        }
      }
    }

    const configDir = path.dirname(CONFIG_FILE_PATH);
    await fs.mkdir(configDir, { recursive: true });

    // 上書き前に直前の設定を退避（ファイルがある時だけ）
    try {
      await fs.access(CONFIG_FILE_PATH);
      const backupDir = path.join(configDir, "backups");
      await fs.mkdir(backupDir, { recursive: true });
      await fs.copyFile(CONFIG_FILE_PATH, path.join(backupDir, "character_config_prev.json"));
    } catch {}

    // 書き込み途中の破損を防ぐアトミック保存
    const tmpPath = `${CONFIG_FILE_PATH}.tmp`;
    await fs.writeFile(tmpPath, JSON.stringify(merged, null, 2), "utf-8");
    await fs.rename(tmpPath, CONFIG_FILE_PATH);

    const [hasCredentials, hasToken] = await Promise.all([
      checkFileExists(CREDENTIALS_PATH),
      checkFileExists(TOKEN_PATH),
    ]);

    return NextResponse.json(
      {
        message: "設定を正常に保存しました。",
        config: {
          ...merged,
          _calendarStatus: {
            hasCredentials,
            hasToken,
          },
        },
      },
      { status: 200 }
    );
  } catch (error) {
    console.error("Failed to save config:", error);
    return NextResponse.json(
      { error: "設定ファイルの保存に失敗しました。" },
      { status: 500 }
    );
  }
}