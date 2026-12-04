@echo off
setlocal
cd /d "%~dp0"
where node >nul 2>nul
if errorlevel 1 (
  echo Instala Node.js LTS desde https://nodejs.org/ antes de continuar.
  pause
  exit /b 1
)
if not exist node_modules\electron (
  echo Instalando dependencias necesarias...
  call npm install
  if errorlevel 1 pause & exit /b 1
)
call npm start
