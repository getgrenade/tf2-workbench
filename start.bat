@echo off
rem Starts TF2 Workbench in dev mode (compiles on the first run, then reloads as the code changes).
rem Close the app window to quit; this console closes with it. Ctrl+C here stops it too.
cd /d "%~dp0"
rem Rust may be installed without its folder on this window's PATH (an Explorer or terminal started before rustup set it): look in rustup's default place.
where cargo >nul 2>nul || if exist "%USERPROFILE%\.cargo\bin\cargo.exe" set "PATH=%USERPROFILE%\.cargo\bin;%PATH%"
where cargo >nul 2>nul || (
  echo Rust ^(cargo^) was not found. Install it from https://rustup.rs and run this again.
  goto :fail
)
if not exist node_modules (
  echo Installing packages...
  call npm install || goto :fail
)
call npm run tauri dev
if errorlevel 1 goto :fail
exit /b 0
:fail
echo.
echo Something went wrong, see the messages above.
pause
exit /b 1
