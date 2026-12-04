@echo off
setlocal
cd /d "%~dp0"
title Crear instalador de MultiChat Blizer

echo ================================================
echo   MultiChat Blizer - Crear instalador de Windows
echo ================================================
echo.
where node >nul 2>nul
if errorlevel 1 (
  echo ERROR: No se encuentra Node.js.
  echo Instala la version LTS desde https://nodejs.org/ y vuelve a ejecutar este archivo.
  echo.
  pause
  exit /b 1
)
where npm >nul 2>nul
if errorlevel 1 (
  echo ERROR: No se encuentra npm. Reinstala Node.js LTS.
  pause
  exit /b 1
)
echo [1/2] Descargando las dependencias necesarias. Requiere conexion a Internet...
call npm install
if errorlevel 1 (
  echo.
  echo ERROR al instalar dependencias. Revisa tu conexion y vuelve a intentarlo.
  pause
  exit /b 1
)
echo.
echo [2/2] Creando el instalador .exe...
call npm run dist:win
if errorlevel 1 (
  echo.
  echo ERROR al generar el instalador.
  pause
  exit /b 1
)
echo.
echo LISTO. Busca MultiChat-Blizer-Setup-2.5.0.exe dentro de la carpeta release.
echo Ejecuta ese instalador para instalar la aplicacion y crear un acceso directo.
echo.
pause
