@echo off
setlocal
cd /d "%~dp0"
set "PY="
where py >nul 2>nul && set "PY=py -3"
if not defined PY (
  where python >nul 2>nul && set "PY=python"
)
if not defined PY (
  echo Python 3 was not found.
  echo Install it from https://www.python.org/downloads/ ^(tick "Add python.exe to PATH"^),
  echo or run this inside WSL:  python3 collect.py
  pause
  exit /b 1
)
echo Using %PY%
%PY% collect.py %*
echo.
echo Finished. You can close this window.
pause
