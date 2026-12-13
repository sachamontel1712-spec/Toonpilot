@echo off
setlocal
cd /d "%~dp0"
title Montaj - telephone
rem Montaj ecoute sur le reseau local : le telephone peut entrer par le Wi-Fi.
set "MONTAJ_LAN=1"
set "PORT=4399"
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

echo.
echo   Demarrage de Montaj pour le telephone...
start "" http://127.0.0.1:4399
rem Le serveur tourne dans cette fenetre, en arriere-plan : elle le tient.
start /b "" "%BUN%" run server/index.ts

rem Verifie que le serveur ecoute, puis affiche l'adresse du telephone.
"%BUN%" run server/telephone_ecran.ts
set "CODE=%errorlevel%"

echo.
if not "%CODE%"=="0" echo   L'adresse ci-dessus ne marchera pas encore : lis les lignes du haut, puis recommence.
echo   Garde cette fenetre ouverte pendant l'utilisation : elle tient le serveur.
echo   Pour arreter Montaj, ferme cette fenetre.
echo.
pause
endlocal
