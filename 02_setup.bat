@echo off
chcp 65001 > nul
cd /d "%~dp0"
echo ====================================================
echo   Synaptide Lite 初回セットアップ
echo ====================================================
echo.
where node >nul 2>nul
if %errorlevel% neq 0 (
  echo [エラー] Node.js がインストールされていません。
  echo https://nodejs.org/ から LTS版をインストールしてください。
  pause
  exit /b 1
)
echo [1/2] 必要なパッケージをインストールしています...
call npm install
echo.
echo [2/2] 外部検索連携ツール (RustXNG / RustScrapling) を公式GitHubから取得中...
powershell -NoProfile -ExecutionPolicy Bypass -Command "$ProgressPreference = 'SilentlyContinue'; function Get-GhWinBin($repo, $outName) { if (Test-Path $outName) { Write-Host ('  -> 既に存在します: ' + $outName); return }; try { $rel = Invoke-RestMethod -Uri ('https://api.github.com/repos/' + $repo + '/releases/latest') -Headers @{'User-Agent'='Synaptide-Setup'}; $exe = $rel.assets | Where-Object { $_.name -match 'windows.*\.exe$' } | Select-Object -First 1; if ($exe) { Write-Host ('  -> ダウンロード中: ' + $exe.name); Invoke-WebRequest -Uri $exe.browser_download_url -OutFile $outName; return }; $zip = $rel.assets | Where-Object { $_.name -match 'windows.*\.zip$' } | Select-Object -First 1; if ($zip) { Write-Host ('  -> ダウンロード中: ' + $zip.name); $tmpZip = 'tmp_' + $outName + '.zip'; $tmpDir = 'tmp_' + $outName; Invoke-WebRequest -Uri $zip.browser_download_url -OutFile $tmpZip; Expand-Archive -Path $tmpZip -DestinationPath $tmpDir -Force; $found = Get-ChildItem -Path $tmpDir -Filter '*.exe' -Recurse | Select-Object -First 1; if ($found) { Copy-Item $found.FullName $outName -Force }; Remove-Item $tmpZip -Force -ErrorAction SilentlyContinue; Remove-Item $tmpDir -Recurse -Force -ErrorAction SilentlyContinue; return }; Write-Warning ('Windows用アセットが見つかりませんでした: ' + $repo) } catch { Write-Warning ($outName + ' の自動取得をスキップしました: ' + $_.Exception.Message) } }; Get-GhWinBin 'sahenjp/RustXNG' 'rustxng.exe'; Get-GhWinBin 'iiinno/RustScrapling' 'rustscrapling.exe'"
echo.
echo セットアップ完了！「03_boot.bat」をダブルクリックして起動してください。
pause
