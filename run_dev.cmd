@echo off
set "PATH=%~dp0node-v20.11.1-win-x64;%PATH%"
echo [Tamagotchi] Iniciando servidor Vite usando Node.js local %~dp0node-v20.11.1-win-x64...
npm run dev
pause
