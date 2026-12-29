import { NextResponse } from "next/server";
import { execFile } from "child_process";
import { promisify } from "util";

const execFileAsync = promisify(execFile);

export async function POST() {
  if (process.platform !== "win32") {
    return NextResponse.json(
      { error: "フォルダ選択ダイアログはWindows環境のみ対応しています。" },
      { status: 400 }
    );
  }

  try {
    const psScript = `
Add-Type -AssemblyName System.Windows.Forms
$f = New-Object System.Windows.Forms.FolderBrowserDialog
$f.Description = "データの保存先フォルダを選択してください"
$f.ShowNewFolderButton = $true
$owner = New-Object System.Windows.Forms.Form
$owner.TopMost = $true
if ($f.ShowDialog($owner) -eq [System.Windows.Forms.DialogResult]::OK) {
  [Console]::OutputEncoding = [System.Text.Encoding]::UTF8
  Write-Output $f.SelectedPath
}
`.trim();

    const { stdout } = await execFileAsync(
      "powershell.exe",
      ["-NoProfile", "-STA", "-Command", psScript],
      { timeout: 60000, encoding: "utf8" }
    );

    const selectedPath = (stdout || "").trim();
    if (!selectedPath) {
      return NextResponse.json({ cancelled: true, path: "" });
    }

    return NextResponse.json({ cancelled: false, path: selectedPath });
  } catch (error) {
    console.error("フォルダ選択エラー:", error);
    return NextResponse.json(
      { error: "フォルダ選択ダイアログを開けませんでした。" },
      { status: 500 }
    );
  }
}