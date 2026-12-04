@echo off
setlocal
cd /d "%~dp0.."
title Definitive MultiChat - Crear instalador local
where node >nul 2>nul || (echo Instala Node.js LTS desde https://nodejs.org/ & pause & exit /b 1)
call npm install || (pause & exit /b 1)
call npm test || (echo Las pruebas han fallado. & pause & exit /b 1)
call npm run dist:win || (pause & exit /b 1)
echo.
echo Listo: el instalador esta en la carpeta release (no se publica).
pause
