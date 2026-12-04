@echo off
setlocal
cd /d "%~dp0.."
title Definitive MultiChat - Publicar nueva version
rem Antes: sube "version" en package.json (por ejemplo 3.0.0 a 3.0.1).
where gh >nul 2>nul || (echo Falta GitHub CLI: winget install GitHub.cli & pause & exit /b 1)
for /f "delims=" %%t in ('gh auth token') do set GH_TOKEN=%%t
if "%GH_TOKEN%"=="" (echo Inicia sesion primero con: gh auth login & pause & exit /b 1)
call npm install || (pause & exit /b 1)
call npm test || (echo Las pruebas han fallado. No se publica nada. & pause & exit /b 1)
call npm run release || (pause & exit /b 1)
echo.
echo Publicado. Los usuarios reciben la actualizacion solos al abrir la app.
pause
