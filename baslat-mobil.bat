@echo off
chcp 65001 >nul
echo ========================================================
echo QRMasa AI - React Native (Expo) Mobil Uygulama Baslatiliyor...
echo ========================================================
set "PATH=%PATH%;C:\Program Files\nodejs"
cd /d "%~dp0mobile"
npx expo start
pause
