@echo off
chcp 65001 > nul
cd /d "%~dp0"
echo ====================================================
echo   Synaptide Lite を起動しています...
echo ====================================================
echo.
powershell -NoProfile -Command "$cfg='config\character_config.json'; if(Test-Path -LiteralPath $cfg){$bk='config\backups'; New-Item -ItemType Directory -Force -Path $bk | Out-Null; $dst=Join-Path $bk ('character_config_' + (Get-Date -Format 'yyyyMMdd') + '.json'); if(-not (Test-Path -LiteralPath $dst)){Copy-Item -LiteralPath $cfg -Destination $dst}; Get-ChildItem -LiteralPath $bk -Filter 'character_config_????????.json' | Sort-Object Name -Descending | Select-Object -Skip 10 | Remove-Item -Force}" >nul 2>nul
echo [1/3] ローカルAIサーバーを確認中（CORS有効化）...
where lms >nul 2>nul
if %errorlevel% equ 0 (
  start /min lms server start --cors
  timeout /t 3 /nobreak > nul
) else (
  echo ※ LM Studio を手動で起動し、ローカルサーバー（CORS有効）をオンにしてください。
)

echo [2/3] ローカル検索エンジン（RustXNG）を起動中...
if exist "%~dp0rustxng.exe" (
  start "RustXNG" /min "%~dp0rustxng.exe" --bind 127.0.0.1 --port 29483
  timeout /t 1 /nobreak > nul
) else (
  echo ※ rustxng.exe が見つかりません（ローカル検索を使う場合は 02_setup.bat を再実行してください）。
)

echo [3/3] トンネルとブラウザの準備中...
where tailscale >nul 2>nul
if %errorlevel% equ 0 (
  start /min "" cmd /k "timeout /t 5 /nobreak >nul && tailscale serve localhost:3000"
)
start "" cmd /c "timeout /t 5 /nobreak >nul && start http://localhost:3000"

echo Next.js サーバーを起動します...
call npm run dev
pause
