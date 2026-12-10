@echo off
setlocal
cd /d "%~dp0"
set "PY="
where py >nul 2>nul && set "PY=py -3"
if not defined PY (
  where python >nul 2>nul && set "PY=python"
)
if not defined PY (
  echo Python 3 was not found. Install it from https://www.python.org/downloads/
  pause
  exit /b 1
)
if not exist "data\corpus\meta.json" (
  echo Building the database the first time, about half a minute...
  %PY% engine\pp.py build >nul
)
echo.
echo  Patch Precedent: see how changes like yours landed in other games.
echo  Describe the change in English, the way patch notes would say it.
echo  Example: reduce the damage of the most used weapon
echo.
set "CHANGE="
set /p "CHANGE=Your planned change: "
if not defined CHANGE (
  echo Nothing entered.
  pause
  exit /b 1
)
echo.
echo  Optional: your game's Steam tags, separated by commas.
echo  Example: Online Co-Op, Third-Person Shooter, PvE
set "TAGS="
set /p "TAGS=Tags, or press Enter to skip: "
echo.
echo Searching...
%PY% engine\pp.py quick "%CHANGE%" --tags "%TAGS%" --open
echo.
echo The report opened in your browser; a copy is in the reports folder.
pause
