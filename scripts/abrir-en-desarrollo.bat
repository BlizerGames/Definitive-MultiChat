@echo off
setlocal
cd /d "%~dp0.."
where node >nul 2>nul || (echo Instala Node.js LTS desde https://nodejs.org/ & pause & exit /b 1)
if not exist node_modules\electron (
  echo Instalando dependencias...
  call npm install || (pause & exit /b 1)
)
call npm start
