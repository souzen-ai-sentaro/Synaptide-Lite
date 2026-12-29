@echo off
chcp 65001 > nul
cd /d "%~dp0"
set "SYN_SRC=%~dp0"
echo ====================================================
echo   Synaptide 安全アップデート（設定・データ保持）
echo ====================================================
echo.
echo 新バージョンのファイルだけを既存の Synaptide フォルダへ上書きします。
echo （config / data / venv / node_modules / 認証ファイルは保護されます）
echo.
echo ※ 先に既存の Synaptide（黒いウィンドウ）をすべて閉じてから実行してください。
pause
powershell -NoProfile -ExecutionPolicy Bypass -STA -Command "$ErrorActionPreference='Stop'; Add-Type -AssemblyName System.Windows.Forms; $src=$env:SYN_SRC.TrimEnd('\'); $d=New-Object System.Windows.Forms.FolderBrowserDialog; $d.Description='更新先の Synaptide フォルダを選択してください'; $d.ShowNewFolderButton=$false; $top=New-Object System.Windows.Forms.Form; $top.TopMost=$true; $res=$d.ShowDialog($top); $top.Dispose(); if($res -ne 'OK'){Write-Host 'キャンセルされました。'; exit 0}; $dst=$d.SelectedPath.TrimEnd('\'); if($src -ieq $dst){Write-Host '[エラー] このフォルダ自身は選択できません。更新前のフォルダを選択してください。'; exit 1}; if(-not (Test-Path -LiteralPath (Join-Path $dst 'package.json'))){Write-Host ('[エラー] 選択したフォルダに package.json が見つかりません: ' + $dst); exit 1}; $cfg=Join-Path $dst 'config\character_config.json'; if((Test-Path -LiteralPath $cfg) -and (-not (Test-Path -LiteralPath (Join-Path $src 'requirements.txt')))){try{if((Get-Content -LiteralPath $cfg -Raw -Encoding UTF8 | ConvertFrom-Json).edition -eq 'pro'){Write-Host '[エラー] 更新先は Pro版 ですが、このツールは Lite版 用です。Pro版のZIPを使ってください。'; exit 1}}catch{}}; if(Test-Path -LiteralPath $cfg){$bkDir=Join-Path $dst 'config\backups'; New-Item -ItemType Directory -Force -Path $bkDir | Out-Null; $ts=Get-Date -Format 'yyyyMMdd_HHmmss'; Copy-Item -LiteralPath $cfg -Destination (Join-Path $bkDir ('character_config_preupdate_' + $ts + '.json')) -Force; Write-Host '[バックアップ] 既存の設定を config\backups に退避しました。'}; Write-Host 'ファイルを更新しています...'; $xf=@((Join-Path $src 'config\character_config.json'),(Join-Path $src 'credentials.json'),(Join-Path $src 'token.json')); $xd=@((Join-Path $src 'data'),(Join-Path $src 'venv'),(Join-Path $src 'node_modules'),(Join-Path $src '.next')); & robocopy $src $dst /E /R:2 /W:1 /NFL /NDL /NP /XF $xf /XD $xd; $rc=$LASTEXITCODE; if($rc -ge 8){Write-Host ('[エラー] コピー中に問題が発生しました（終了コード: ' + $rc + '）。'); exit 1}; Write-Host ('アップデートが完了しました！（終了コード: ' + $rc + '）'); Write-Host 'パッケージの追加や更新がある場合に備え、更新先フォルダ内の「02_setup.bat」を1回実行してから「03_boot.bat」で起動してください。'"
pause
