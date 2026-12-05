@echo off
rem Damage on your phone against the real server (live mode): sign in, real bills, real scanning.
rem Double-click it, or run scripts\start-live.cmd. Add --tunnel if the phone cannot reach this PC.
rem `npx expo start` on its own stays demo mode (example data, no sign-in).
cd /d "%~dp0.."
set EXPO_PUBLIC_API_URL=https://bill-split-rouge.vercel.app
echo Live mode: %EXPO_PUBLIC_API_URL%
npx expo start --clear %*
if errorlevel 1 pause
