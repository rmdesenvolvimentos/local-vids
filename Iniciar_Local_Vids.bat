@echo off
title Local Vids - Servidor Local
cd /d "%~dp0"
echo Iniciando Local Vids...
start "" http://localhost:3456
node server/index.js
pause
