@echo off
chcp 65001 >nul
echo ========================================================
echo QRMasa AI - Node.js + Express Backend Sunucusu Baslatiliyor...
echo ========================================================
set "PATH=%PATH%;C:\Program Files\nodejs"
cd /d "%~dp0backend"
npm start
pause
