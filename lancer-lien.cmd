@echo off
setlocal
cd /d "%~dp0"
title Montaj - lien public (code obligatoire)
set "BUN="

where bun >nul 2>nul
if %errorlevel%==0 set "BUN=bun"
if not defined BUN if exist "%LOCALAPPDATA%\Programs\@codebufffreebuff-desktop\resources\bun\bun-baseline.exe" set "BUN=%LOCALAPPDATA%\Programs\@codebufffreebuff-desktop\resources\bun\bun-baseline.exe"
if not defined BUN if exist "%USERPROFILE%\.bun\bin\bun.exe" set "BUN=%USERPROFILE%\.bun\bin\bun.exe"

if not defined BUN (
  echo.
  echo   Bun est introuvable sur ce poste.
  echo   Installe-le en une commande PowerShell : irm bun.sh/install.ps1 ^| iex
  echo   Puis relance ce fichier.
  echo.
  pause
  exit /b 1
)

rem Tout se passe dans server\lien.ts : tunnel, code d'acces, affichage.
"%BUN%" run server/lien.ts

echo.
echo   Montaj et le tunnel sont arretes.
pause
endlocal
