@echo off
setlocal
cd /d "%~dp0.."
title Definitive MultiChat - Publicar nueva version
rem Antes: sube "version" en package.json (por ejemplo 3.1.0 a 3.1.1) y anade la entrada en CHANGELOG.md.
set "GH=C:\Program Files\GitHub CLI\gh.exe"
if not exist "%GH%" (echo Falta GitHub CLI: winget install GitHub.cli & pause & exit /b 1)
"%GH%" auth status >nul 2>nul || (echo Inicia sesion primero con: gh auth login & pause & exit /b 1)
for /f "delims=" %%v in ('node -p "require('./package.json').version"') do set VER=%%v
call npm install || (pause & exit /b 1)
call npm test || (echo Las pruebas han fallado. No se publica nada. & pause & exit /b 1)
call npm run dist:win || (pause & exit /b 1)
git push origin main
rem latest.yml es imprescindible: es lo que leen las apps instaladas para actualizarse solas.
"%GH%" release create v%VER% --target main --latest --title "Definitive MultiChat %VER%" --generate-notes "release\Definitive-MultiChat-Setup-%VER%.exe" "release\Definitive-MultiChat-Setup-%VER%.exe.blockmap" "release\latest.yml" || (pause & exit /b 1)
echo.
echo Publicada la version %VER%. Los usuarios reciben la actualizacion solos al abrir la app.
pause
