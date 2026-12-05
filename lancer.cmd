@echo off
setlocal
cd /d "%~dp0"
start "" http://127.0.0.1:4399

where bun >nul 2>nul
if %errorlevel%==0 (
  bun run server/index.ts
  goto :end
)

if exist "%LOCALAPPDATA%\Programs\@codebufffreebuff-desktop\resources\bun\bun-baseline.exe" (
  "%LOCALAPPDATA%\Programs\@codebufffreebuff-desktop\resources\bun\bun-baseline.exe" run server/index.ts
  goto :end
)

if exist "%USERPROFILE%\.bun\bin\bun.exe" (
  "%USERPROFILE%\.bun\bin\bun.exe" run server/index.ts
  goto :end
)

echo.
echo   Bun est introuvable sur ce poste.
echo   Installe-le en une commande (PowerShell) : irm bun.sh/install.ps1 ^| iex
echo   Puis relance ce fichier.
echo.
pause

:end
