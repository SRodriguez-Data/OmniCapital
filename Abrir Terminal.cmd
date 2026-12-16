@echo off
setlocal
cd /d "%~dp0web" || exit /b 1
echo OmniCapital Terminal - http://127.0.0.1:3377/terminal
echo Abre esa direccion en tu navegador y manten esta ventana abierta.
call npm.cmd run dev -- --hostname 127.0.0.1 --port 3377
if errorlevel 1 pause
